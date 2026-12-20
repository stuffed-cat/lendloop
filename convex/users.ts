import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUser, requireAdmin } from "./lib/auth";
import { fail } from "./lib/errors";

function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function adminEmailSet(): Set<string> {
  return new Set(
    (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** The first non-empty human name we can find, with a friendly fallback. */
function displayName(identityName: string | undefined, email: string): string {
  const trimmed = (identityName ?? "").trim();
  if (trimmed) return trimmed;
  if (email) return email.split("@")[0];
  return "LendLoop member";
}

/**
 * Called once when the dashboard loads. Upserts the caller's own profile from
 * their Clerk identity. The client cannot choose its subject, email or role.
 *
 * Admin role: granted when the lowercased identity email is listed in the
 * ADMIN_EMAILS deployment variable. The env var is authoritative for granting;
 * per the assignment brief, an existing role is kept otherwise.
 */
export const sync = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) fail("Please sign in to continue.");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", identity.subject))
      .unique();

    const identityEmail = normalizeEmail(identity.email);
    const email = identityEmail || existing?.email || "";
    const role = adminEmailSet().has(email) ? "admin" : (existing?.role ?? "user");
    const name = (identity.name ?? "").trim() || existing?.name || displayName(undefined, email);

    if (existing) {
      const changes: { email?: string; name?: string; role?: "admin" | "user" } = {};
      if (existing.email !== email) changes.email = email;
      if ((existing.name ?? "") !== name) changes.name = name;
      if (existing.role !== role) changes.role = role;
      if (Object.keys(changes).length > 0) {
        await ctx.db.patch(existing._id, changes);
      }
      return {
        clerkSubject: existing.clerkSubject,
        email,
        name,
        role,
        trustedLender: existing.trustedLender,
      };
    }

    await ctx.db.insert("users", {
      clerkSubject: identity.subject,
      email,
      name,
      role,
      trustedLender: false,
      createdAt: Date.now(),
    });

    return {
      clerkSubject: identity.subject,
      email,
      name,
      role,
      trustedLender: false,
    };
  },
});

/** The caller's own profile, including the admin flag used to show the Admin tab. */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return {
      _id: user._id,
      clerkSubject: user.clerkSubject,
      email: user.email,
      name: user.name ?? "",
      role: user.role,
      trustedLender: user.trustedLender,
      createdAt: user.createdAt,
    };
  },
});

/** Admin-only: mark a lender as trusted (or remove that status). */
export const setTrustedLender = mutation({
  args: {
    clerkSubject: v.string(),
    trusted: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const target = await ctx.db
      .query("users")
      .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", args.clerkSubject))
      .unique();
    if (!target) fail("That lender could not be found.");

    if (target.trustedLender !== args.trusted) {
      await ctx.db.patch(target._id, { trustedLender: args.trusted });
    }
    return {
      ok: true,
      clerkSubject: args.clerkSubject,
      trustedLender: args.trusted,
    };
  },
});
