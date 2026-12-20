import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./errors";

type Ctx = QueryCtx | MutationCtx;

/**
 * Look up the signed-in user's LendLoop profile. The Clerk JWT subject is the
 * stable link between Clerk and this table. Users are created by users.sync.
 */
export async function getCurrentUser(ctx: Ctx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    fail("Please sign in to continue.");
  }
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", identity.subject))
    .unique();
  if (!user) {
    fail("Your LendLoop profile is not ready yet. Refresh the page and try again.");
  }
  return user;
}

/** Any authenticated LendLoop user. */
export async function requireUser(ctx: Ctx): Promise<Doc<"users">> {
  return await getCurrentUser(ctx);
}

/** Authenticated admin only. Never rely on the UI for this check. */
export async function requireAdmin(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") {
    fail("This action is only available to LendLoop admins.");
  }
  return user;
}
