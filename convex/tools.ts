import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";
import { fail } from "./lib/errors";
import { categoryValidator, conditionValidator } from "./lib/validators";
import { computeLoanAvailability, todayIso, type LoanLike } from "../lib/availability";
import { TOOL_CATEGORIES, TOOL_CONDITIONS, type ToolCategory, type ToolCondition } from "../lib/constants";

interface ToolFields {
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
}

function validateToolFields(input: ToolFields): ToolFields {
  const name = input.name.trim().replace(/\s+/g, " ");
  const description = input.description.trim();

  if (name.length < 2 || name.length > 80) {
    fail("Give the tool a name between 2 and 80 characters.");
  }
  if (description.length < 10 || description.length > 500) {
    fail("Add a short description between 10 and 500 characters.");
  }
  if (!TOOL_CATEGORIES.includes(input.category)) {
    fail("Choose one of the listed tool categories.");
  }
  if (!TOOL_CONDITIONS.includes(input.condition)) {
    fail("Choose one of the listed tool conditions.");
  }
  return { name, category: input.category, condition: input.condition, description };
}

/** All approved loans, grouped by tool, for the availability calculation. */
async function approvedLoansByTool(ctx: QueryCtx): Promise<Map<string, LoanLike[]>> {
  const approved = await ctx.db
    .query("requests")
    .withIndex("by_status", (q) => q.eq("status", "approved"))
    .collect();

  const byTool = new Map<string, LoanLike[]>();
  for (const request of approved) {
    const loans = byTool.get(request.toolId) ?? [];
    loans.push({
      status: request.status,
      startDate: request.startDate,
      endDate: request.endDate,
    });
    byTool.set(request.toolId, loans);
  }
  return byTool;
}

async function isTrustedLender(ctx: QueryCtx, ownerId: string, cache: Map<string, boolean>): Promise<boolean> {
  const cached = cache.get(ownerId);
  if (cached !== undefined) return cached;
  const owner = await ctx.db
    .query("users")
    .withIndex("by_clerk_subject", (q) => q.eq("clerkSubject", ownerId))
    .unique();
  const trusted = owner?.trustedLender ?? false;
  cache.set(ownerId, trusted);
  return trusted;
}

/**
 * PUBLIC landing-page query. Intentionally returns only name + category for
 * tools that are active and not currently on loan. Never add owner fields or
 * document IDs here: this query is readable without signing in.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const today = todayIso();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_active", (q) => q.eq("active", true))
      .collect();
    const loansByTool = await approvedLoansByTool(ctx);

    return tools
      .filter(
        (tool) => computeLoanAvailability(loansByTool.get(tool._id) ?? [], today) === "available",
      )
      .map((tool) => ({ name: tool.name, category: tool.category }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/**
 * Authenticated tool board. Adds availability, condition, description, owner
 * display details, the trusted-lender flag and IDs needed by the UI. Optionally
 * filter by category.
 */
export const listAuthenticated = query({
  args: { category: v.optional(categoryValidator) },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    const today = todayIso();
    const allActive = await ctx.db
      .query("tools")
      .withIndex("by_active", (q) => q.eq("active", true))
      .collect();
    const tools = args.category ? allActive.filter((tool) => tool.category === args.category) : allActive;
    const loansByTool = await approvedLoansByTool(ctx);
    const lenderCache = new Map<string, boolean>();

    const result = [];
    for (const tool of tools) {
      result.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        ownerId: tool.ownerId,
        ownerName: tool.ownerName,
        trustedLender: await isTrustedLender(ctx, tool.ownerId, lenderCache),
        availabilityStatus: computeLoanAvailability(loansByTool.get(tool._id) ?? [], today),
      });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Any signed-in user can list a tool; ownership always comes from the identity. */
export const create = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const fields = validateToolFields(args);
    const now = Date.now();

    const toolId = await ctx.db.insert("tools", {
      ownerId: user.clerkSubject,
      ownerName: user.name?.trim() || user.email || "LendLoop member",
      ...fields,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    return { toolId };
  },
});

/** Only the owner can edit their listing; admins may remove, not rewrite. */
export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || !tool.active) fail("That tool listing could not be found.");
    if (tool.ownerId !== user.clerkSubject) {
      fail("Only the owner can edit this listing.");
    }

    const fields = validateToolFields(args);
    await ctx.db.patch(tool._id, { ...fields, updatedAt: Date.now() });
    return { ok: true };
  },
});

/**
 * Soft delete: owner or admin. active=false hides the listing from every
 * board while keeping its requests and automation history for the audit trail.
 */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) fail("That tool listing could not be found.");
    if (tool.ownerId !== user.clerkSubject && user.role !== "admin") {
      fail("Only the owner or a LendLoop admin can remove this listing.");
    }
    if (!tool.active) return { ok: true, alreadyRemoved: true };

    await ctx.db.patch(tool._id, { active: false, updatedAt: Date.now() });
    return { ok: true, alreadyRemoved: false };
  },
});
