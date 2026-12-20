"use node";

import { createHmac } from "node:crypto";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const MAX_ATTEMPTS = 3; // first try + 2 retries
const RETRY_DELAYS_MS = [500, 1_000];
const REQUEST_TIMEOUT_MS = 8_000;

interface NotificationPayload {
  event: string;
  requestId: Id<"requests">;
  toolId: Id<"tools">;
  toolName: string;
  startDate: string;
  endDate: string;
  status: string;
  recipientName: string;
  recipientEmail: string;
  message: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Sign exactly like lib/security.ts: hex HMAC-SHA256(secret, `${ts}.${body}`). */
function signRequest(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

function describeError(error: unknown, timedOut: boolean): string {
  if (timedOut) return `no response within ${REQUEST_TIMEOUT_MS / 1000}s`;
  if (error instanceof Error && error.message.trim()) return error.message.trim().slice(0, 140);
  return "unknown network error";
}

async function recordFailure(ctx: ActionCtx, payload: NotificationPayload, reason: string): Promise<void> {
  const message = `Notification about "${payload.toolName}" failed after ${MAX_ATTEMPTS} attempts (${reason}).`;
  console.error(`[LendLoop automation] ${message} request=${payload.requestId} event=${payload.event}`);
  try {
    await ctx.runMutation(internal.requests.addAutomationEventInternal, {
      requestId: payload.requestId,
      toolId: payload.toolId,
      type: "notification_failed",
      message,
    });
  } catch (error) {
    // Never let logging hide the original failure; Convex logs keep both.
    console.error("[LendLoop automation] Could not record notification failure.", error);
  }
}

/**
 * Calls the n8n request-notification webhook with an HMAC-signed JSON body.
 * The exact JSON string that is signed is the string sent as the request body.
 *
 * Retries twice on network errors, timeouts and non-2xx responses. A failure
 * after the last attempt is written to automationEvents so it is visible in
 * the app (and in Convex logs) instead of failing silently. The n8n side also
 * verifies the timestamp (300s skew) and signature before processing.
 */
export const notifyRequestEvent = internalAction({
  args: {
    event: v.string(),
    requestId: v.id("requests"),
    toolId: v.id("tools"),
    toolName: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    status: v.string(),
    recipientName: v.string(),
    recipientEmail: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const payload: NotificationPayload = { ...args };
    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;

    if (!url || !secret) {
      await recordFailure(ctx, payload, "N8N_REQUEST_WEBHOOK_URL or N8N_WEBHOOK_SECRET is not configured");
      return { ok: false };
    }

    // Send only the fields the notification workflow needs.
    const rawBody = JSON.stringify({
      event: payload.event,
      requestId: payload.requestId,
      toolId: payload.toolId,
      toolName: payload.toolName,
      startDate: payload.startDate,
      endDate: payload.endDate,
      status: payload.status,
      recipientName: payload.recipientName,
      recipientEmail: payload.recipientEmail,
      message: payload.message,
    });

    let lastError = "unknown error";

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const signature = signRequest(secret, timestamp, rawBody);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let delivered = false;
      let timedOut = false;

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-timestamp": timestamp,
            "x-signature": signature,
          },
          body: rawBody,
          signal: controller.signal,
        });
        if (!response.ok) {
          lastError = `n8n returned HTTP ${response.status}`;
        } else {
          delivered = true;
        }
        // Drain the small JSON body so the socket can be reused.
        await response.text().catch(() => undefined);
      } catch (error) {
        timedOut = controller.signal.aborted;
        lastError = describeError(error, timedOut);
      } finally {
        clearTimeout(timeout);
      }

      if (delivered) {
        try {
          await ctx.runMutation(internal.requests.addAutomationEventInternal, {
            requestId: payload.requestId,
            toolId: payload.toolId,
            type: "notification_delivered",
            message: `Notification delivered to ${payload.recipientName || "the recipient"} about "${payload.toolName}".`,
          });
        } catch (error) {
          // Delivery already succeeded: do NOT retry it just to record an event.
          console.error("[LendLoop automation] Could not record delivery event.", error);
        }
        return { ok: true };
      }

      console.warn(
        `[LendLoop automation] Notification attempt ${attempt}/${MAX_ATTEMPTS} failed for request=${payload.requestId}: ${lastError}`,
      );
      if (attempt < MAX_ATTEMPTS) {
        await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 1_000);
      }
    }

    await recordFailure(ctx, payload, lastError);
    return { ok: false };
  },
});
