import { v } from "convex/values";
import {
  REMINDER_STATUSES,
  REQUEST_STATUSES,
  ROLES,
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
} from "../../lib/constants";

/**
 * Build a union validator from the shared constant lists so the UI and the
 * database schema cannot drift apart.
 */
function literalUnion(values: readonly string[]) {
  const literals = values.map((value) => v.literal(value)) as Parameters<typeof v.union>;
  return v.union(...literals);
}

export const categoryValidator = literalUnion(TOOL_CATEGORIES);
export const conditionValidator = literalUnion(TOOL_CONDITIONS);
export const requestStatusValidator = literalUnion(REQUEST_STATUSES);
export const reminderStatusValidator = literalUnion(REMINDER_STATUSES);
export const roleValidator = literalUnion(ROLES);
