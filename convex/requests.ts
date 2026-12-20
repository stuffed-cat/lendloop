import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { requireAdmin, requireUser } from "./lib/auth";
import { fail } from "./lib/errors";
import { daysOverdue, isValidIsoDate, rangesOverlap, todayIso } from "../lib/availability";
import type { RequestStatus } from "../lib/constants";

type RequestEventName =
  | "request_created"
  | "request_approved"
  | "request_declined"
  | "request_returned";

interface RequestNotification {
  event: RequestEventName;
  requestId: Id<"requests">;
  toolId: Id<"tools">;
  toolName: string;
  startDate: string;
  endDate: string;
  status: RequestStatus;
  recipientName: string;
  recipientEmail: string;
  message: string;
}

/** Schedule the Convex -> n8n notification after the mutation commits. */
async function scheduleRequestNotification(
  ctx: MutationCtx,
  notification: RequestNotification,
): Promise<void> {
  await ctx.scheduler.runAfter(0, internal.automation.notifyRequestEvent, notification);
}

/** Shape shared by My requests, Incoming requests and Admin -> All loans. */
async function toRequestView(ctx: QueryCtx, request: Doc<"requests">) {
  const tool = await ctx.db.get(request.toolId);
  return {
    _id: request._id,
    toolId: request.toolId,
    toolName: tool?.name ?? "Removed tool",
    ownerId: request.ownerId,
    ownerName: tool?.ownerName ?? "Tool owner",
    borrowerId: request.borrowerId,
    borrowerName: request.borrowerName,
    borrowerEmail: request.borrowerEmail,
    startDate: request.startDate,
    endDate: request.endDate,
    status: request.status,
    reminderStatus: request.reminderStatus,
    lastReminderAt: request.lastReminderAt,
    reminderKey: request.reminderKey,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

/**
 * Create a borrow request for the signed-in user.
 * Rules: cannot borrow your own tool; dates must be valid, ordered and not in
 * the past; no overlap with a pending or approved request on the same tool.
 */
export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    if (!isValidIsoDate(args.startDate) || !isValidIsoDate(args.endDate)) {
      fail("Choose valid start and end dates.");
    }
    if (args.startDate > args.endDate) {
      fail("The start date must be on or before the end date.");
    }
    const today = todayIso();
    if (args.startDate < today) {
      fail("The start date cannot be in the past.");
    }
    if (args.endDate < today) {
      fail("The end date cannot be in the past.");
    }

    const tool = await ctx.db.get(args.toolId);
    if (!tool || !tool.active) fail("That tool is no longer available to borrow.");
    if (tool.ownerId === user.clerkSubject) {
      fail("You cannot borrow your own tool.");
    }

    const existing = await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();
    const conflict = existing.find(
      (request) =>
        (request.status === "pending" || request.status === "approved") &&
        rangesOverlap(request.startDate, request.endDate, args.startDate, args.endDate),
    );
    if (conflict) {
      fail("This tool already has a pending or approved request for those dates.");
    }

    const now = Date.now();
    const borrowerName = user.name?.trim() || user.email || "A neighbor";
    const requestId = await ctx.db.insert("requests", {
      toolId: tool._id,
      ownerId: tool.ownerId,
      borrowerId: user.clerkSubject,
      borrowerEmail: user.email,
      borrowerName,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      reminderStatus: "none",
      createdAt: now,
      updatedAt: now,
    });

    // Notify the owner. Only the fields the notification needs are included.
    const owner = await ctx.db
      .query("users")
      .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", tool.ownerId))
      .unique();
    await scheduleRequestNotification(ctx, {
      event: "request_created",
      requestId,
      toolId: tool._id,
      toolName: tool.name,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      recipientName: owner?.name?.trim() || tool.ownerName,
      recipientEmail: owner?.email ?? "",
      message: `New borrow request from ${borrowerName} for ${tool.name} (${args.startDate} to ${args.endDate}).`,
    });

    return { requestId };
  },
});

/**
 * Approve or decline a pending request. Only the owner of the requested tool
 * may decide. Approving checks for another approved loan with overlapping
 * dates one more time (the final guard against double-booking).
 */
export const decide = mutation({
  args: {
    requestId: v.id("requests"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) fail("That borrow request could not be found.");
    const tool = await ctx.db.get(request.toolId);
    if (!tool) fail("The tool for this request could not be found.");

    if (request.ownerId !== user.clerkSubject || tool.ownerId !== user.clerkSubject) {
      fail("Only the tool owner can respond to this request.");
    }
    if (request.status !== "pending") {
      fail(`This request has already been ${request.status}.`);
    }

    if (args.decision === "approved") {
      if (!tool.active) {
        fail("This listing has been removed and cannot be lent. Decline the request instead.");
      }
      const siblings = await ctx.db
        .query("requests")
        .withIndex("by_tool", (q) => q.eq("toolId", request.toolId))
        .collect();
      const conflict = siblings.find(
        (other) =>
          other._id !== request._id &&
          other.status === "approved" &&
          rangesOverlap(other.startDate, other.endDate, request.startDate, request.endDate),
      );
      if (conflict) {
        fail("Another approved loan overlaps these dates. Decline this request or adjust the other loan first.");
      }
    }

    const nextStatus: RequestStatus = args.decision;
    await ctx.db.patch(request._id, { status: nextStatus, updatedAt: Date.now() });

    await scheduleRequestNotification(ctx, {
      event: nextStatus === "approved" ? "request_approved" : "request_declined",
      requestId: request._id,
      toolId: tool._id,
      toolName: tool.name,
      startDate: request.startDate,
      endDate: request.endDate,
      status: nextStatus,
      recipientName: request.borrowerName,
      recipientEmail: request.borrowerEmail,
      message: `Your request for ${tool.name} (${request.startDate} to ${request.endDate}) was ${nextStatus}.`,
    });

    return { requestId: request._id, status: nextStatus };
  },
});

/** Only the tool owner can mark an approved loan as returned. */
export const markReturned = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) fail("That borrow request could not be found.");
    const tool = await ctx.db.get(request.toolId);
    if (!tool) fail("The tool for this request could not be found.");

    if (request.ownerId !== user.clerkSubject || tool.ownerId !== user.clerkSubject) {
      fail("Only the tool owner can mark this loan as returned.");
    }
    if (request.status !== "approved") {
      fail("Only an approved loan can be marked as returned.");
    }

    await ctx.db.patch(request._id, { status: "returned", updatedAt: Date.now() });

    await scheduleRequestNotification(ctx, {
      event: "request_returned",
      requestId: request._id,
      toolId: tool._id,
      toolName: tool.name,
      startDate: request.startDate,
      endDate: request.endDate,
      status: "returned",
      recipientName: request.borrowerName,
      recipientEmail: request.borrowerEmail,
      message: `The loan of ${tool.name} (${request.startDate} to ${request.endDate}) was marked as returned.`,
    });

    return { requestId: request._id, status: "returned" as const };
  },
});

/** Requests the signed-in user has made (scoped by identity, not by argument). */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user.clerkSubject))
      .order("desc")
      .take(100);

    const views = [];
    for (const request of requests) views.push(await toRequestView(ctx, request));
    return views;
  },
});

/** Requests on the signed-in user's own tools. Includes borrower contact info. */
export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_owner", (q) => q.eq("ownerId", user.clerkSubject))
      .order("desc")
      .take(100);

    const views = [];
    for (const request of requests) views.push(await toRequestView(ctx, request));
    return views;
  },
});

/** Admin-only view of every loan, including bookings for removed listings. */
export const listAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const requests = await ctx.db.query("requests").order("desc").take(500);
    const views = [];
    for (const request of requests) views.push(await toRequestView(ctx, request));
    return views;
  },
});

/** Recent automation history for one request. Visible to its two parties and admins. */
export const listActivity = query({
  args: { requestId: v.id("requests") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) fail("That borrow request could not be found.");

    const isParticipant =
      user.clerkSubject === request.borrowerId || user.clerkSubject === request.ownerId;
    if (!isParticipant && user.role !== "admin") {
      fail("You do not have access to this request's activity.");
    }

    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_request", (q) => q.eq("requestId", args.requestId))
      .order("desc")
      .take(10);

    return events.map((event) => ({
      _id: event._id,
      type: event.type,
      message: event.message,
      createdAt: event.createdAt,
    }));
  },
});

/**
 * INTERNAL: data source for the daily overdue workflow. Minimal fields only.
 * Excludes approved loans already reminded for this due date (reminderKey =
 * `${requestId}:${endDate}`); failed reminders are included so they retry on
 * the next run. Returned, declined and pending requests are never returned.
 */
export const overdueInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayIso();
    const approved = await ctx.db
      .query("requests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const loans = [];
    for (const request of approved) {
      if (request.endDate >= today) continue;
      const reminderKey = `${request._id}:${request.endDate}`;
      if (request.reminderStatus === "sent" && request.reminderKey === reminderKey) continue;

      const tool = await ctx.db.get(request.toolId);
      loans.push({
        requestId: request._id,
        toolName: tool?.name ?? "Removed tool",
        borrowerEmail: request.borrowerEmail,
        dueDate: request.endDate,
        daysOverdue: daysOverdue(request.endDate, today),
        reminderKey,
      });
    }
    return loans.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  },
});

/**
 * INTERNAL: idempotent reminder write-back from n8n.
 * If this request already has the same reminderKey recorded as "sent", the
 * call returns { ok: true, duplicate: true } and writes nothing (no duplicate
 * event, no duplicate reminder row). reminderKey must match the request's own
 * `${requestId}:${endDate}`, so a caller cannot invent keys.
 */
export const recordReminderInternal = internalMutation({
  args: {
    requestId: v.id("requests"),
    reminderKey: v.string(),
    reminderDate: v.string(),
    sentAt: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request) {
      return { ok: false as const, duplicate: false, error: "request_not_found" as const };
    }

    const expectedKey = `${request._id}:${request.endDate}`;
    if (args.reminderKey !== expectedKey) {
      return { ok: false as const, duplicate: false, error: "reminder_key_mismatch" as const };
    }
    if (request.status !== "approved" && request.status !== "returned") {
      return { ok: false as const, duplicate: false, error: "request_not_overdue" as const };
    }
    if (!isValidIsoDate(args.reminderDate)) {
      return { ok: false as const, duplicate: false, error: "invalid_reminder_date" as const };
    }
    const sentAtMs = Date.parse(args.sentAt);
    if (!Number.isFinite(sentAtMs)) {
      return { ok: false as const, duplicate: false, error: "invalid_sent_at" as const };
    }

    // The idempotency check: a retry of an already-recorded success is a no-op.
    if (request.reminderKey === args.reminderKey && request.reminderStatus === "sent") {
      return { ok: true as const, duplicate: true as const };
    }

    const tool = await ctx.db.get(request.toolId);
    const toolName = tool?.name ?? "Removed tool";
    const channel = (args.channel ?? "mock").trim().slice(0, 50) || "mock";
    const outline = args.status === "sent" ? "sent" : "failed";
    const now = Date.now();

    await ctx.db.patch(request._id, {
      reminderStatus: args.status,
      reminderKey: args.reminderKey,
      lastReminderAt: sentAtMs,
      updatedAt: now,
    });
    await ctx.db.insert("automationEvents", {
      requestId: request._id,
      toolId: request.toolId,
      type: `reminder_${outline}`,
      message: `Overdue reminder ${outline} via ${channel} for "${toolName}" (due ${request.endDate}).`,
      createdAt: now,
    });

    return { ok: true as const, duplicate: false as const };
  },
});

/**
 * INTERNAL: append an automation event. Used by automation.ts for delivered /
 * failed request notifications. Messages are capped to keep rows small.
 */
export const addAutomationEventInternal = internalMutation({
  args: {
    requestId: v.id("requests"),
    toolId: v.id("tools"),
    type: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const type = args.type.trim().slice(0, 60) || "automation";
    const message = args.message.trim().slice(0, 300) || "Automation event";
    await ctx.db.insert("automationEvents", {
      requestId: args.requestId,
      toolId: args.toolId,
      type,
      message,
      createdAt: Date.now(),
    });
    return { ok: true };
  },
});
