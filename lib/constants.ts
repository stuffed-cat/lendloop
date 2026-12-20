/**
 * Shared vocabulary for the LendLoop UI and Convex validators.
 * Keep these lists in sync with convex/lib/validators.ts (which derives its
 * validators from these arrays, so there is a single source of truth).
 */
export const TOOL_CATEGORIES = [
  "power tools",
  "hand tools",
  "garden",
  "kitchen",
  "camping",
  "other",
] as const;

export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const TOOL_CONDITIONS = ["new", "like new", "good", "fair", "well used"] as const;

export type ToolCondition = (typeof TOOL_CONDITIONS)[number];

export const REQUEST_STATUSES = ["pending", "approved", "declined", "returned"] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REMINDER_STATUSES = ["none", "sent", "failed"] as const;

export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const ROLES = ["admin", "user"] as const;

export type Role = (typeof ROLES)[number];
