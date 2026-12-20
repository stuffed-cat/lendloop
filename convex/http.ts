import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { verifyPayload } from "../lib/security";

/**
 * Convex HTTP Actions (https://<deployment>.convex.site). These endpoints are
 * server-to-server only, so there is no CORS handling. Every POST must carry:
 *   x-timestamp: unix seconds
 *   x-signature: hex HMAC-SHA256(CONVEX_HTTP_SECRET, `${timestamp}.${rawBody}`)
 * Requests with a missing/invalid signature or a timestamp more than 300
 * seconds from the server clock are rejected before the body is parsed.
 */

const http = httpRouter();
const MAX_BODY_CHARS = 16_384;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Returns an error Response when the request is not authentic, otherwise null.
 * The raw body string passed here must be exactly what was signed.
 */
async function authenticate(request: Request, rawBody: string): Promise<Response | null> {
  const secret = process.env.CONVEX_HTTP_SECRET;
  if (!secret) {
    console.error("[LendLoop http] CONVEX_HTTP_SECRET is not configured; rejecting request.");
    return jsonResponse({ ok: false, error: "server_misconfigured" }, 500);
  }

  const timestamp = request.headers.get("x-timestamp");
  const signature = request.headers.get("x-signature");
  if (!timestamp || !signature) {
    return jsonResponse({ ok: false, error: "unauthorized" }, 401);
  }

  const valid = await verifyPayload(secret, timestamp, rawBody, signature);
  if (!valid) {
    return jsonResponse({ ok: false, error: "unauthorized" }, 401);
  }
  return null;
}

/** Read the signed raw body with a small size cap; returns a Response on failure. */
async function readBody(request: Request): Promise<{ rawBody: string } | { error: Response }> {
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_CHARS) {
    return { error: jsonResponse({ ok: false, error: "payload_too_large" }, 413) };
  }
  return { rawBody };
}

function parseJson(rawBody: string): unknown | undefined {
  try {
    return JSON.parse(rawBody);
  } catch {
    return undefined;
  }
}

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => jsonResponse({ ok: true })),
});

/**
 * POST /automation/overdue
 * Body: {"action":"list_overdue"}
 * Returns: { loans: [{ requestId, toolName, borrowerEmail, dueDate,
 *                       daysOverdue, reminderKey }] }
 * Called daily by the n8n overdue workflow.
 */
http.route({
  path: "/automation/overdue",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const bodyResult = await readBody(request);
    if ("error" in bodyResult) return bodyResult.error;
    const { rawBody } = bodyResult;

    const authError = await authenticate(request, rawBody);
    if (authError) return authError;

    const payload = parseJson(rawBody);
    if (!isRecord(payload) || payload.action !== "list_overdue") {
      return jsonResponse({ ok: false, error: "unsupported_action" }, 400);
    }

    const loans = await ctx.runQuery(internal.requests.overdueInternal, {});
    return jsonResponse({ loans });
  }),
});

/**
 * POST /automation/reminder-result
 * Body: { requestId, reminderKey, reminderDate, sentAt, status, channel? }
 * Returns: { ok: true, duplicate: boolean } on an accepted write-back.
 * Idempotent by reminderKey; a retry of a recorded success returns
 * { ok: true, duplicate: true } and writes no duplicate event.
 */
http.route({
  path: "/automation/reminder-result",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const bodyResult = await readBody(request);
    if ("error" in bodyResult) return bodyResult.error;
    const { rawBody } = bodyResult;

    const authError = await authenticate(request, rawBody);
    if (authError) return authError;

    const payload = parseJson(rawBody);
    if (!isRecord(payload)) {
      return jsonResponse({ ok: false, error: "invalid_payload" }, 400);
    }

    const { requestId, reminderKey, reminderDate, sentAt, status, channel } = payload;
    const validFields =
      typeof requestId === "string" &&
      requestId.length > 0 &&
      requestId.length <= 128 &&
      typeof reminderKey === "string" &&
      reminderKey.length > 0 &&
      reminderKey.length <= 200 &&
      typeof reminderDate === "string" &&
      reminderDate.length <= 10 &&
      typeof sentAt === "string" &&
      sentAt.length > 0 &&
      sentAt.length <= 64 &&
      (status === "sent" || status === "failed") &&
      (channel === undefined || (typeof channel === "string" && channel.length <= 50));

    if (!validFields) {
      return jsonResponse({ ok: false, error: "invalid_payload" }, 400);
    }

    const result = await ctx.runMutation(internal.requests.recordReminderInternal, {
      requestId: requestId as Id<"requests">,
      reminderKey,
      reminderDate,
      sentAt,
      status,
      channel: typeof channel === "string" && channel.length > 0 ? channel : undefined,
    });

    if (!result.ok) {
      const statusCode =
        result.error === "request_not_found"
          ? 404
          : result.error === "request_not_overdue"
            ? 409
            : 400;
      return jsonResponse({ ok: false, duplicate: false, error: result.error }, statusCode);
    }

    return jsonResponse({ ok: true, duplicate: result.duplicate });
  }),
});

export default http;
