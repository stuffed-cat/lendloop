import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  categoryValidator,
  conditionValidator,
  reminderStatusValidator,
  requestStatusValidator,
  roleValidator,
} from "./lib/validators";

export default defineSchema({
  users: defineTable({
    clerkSubject: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    role: roleValidator,
    trustedLender: v.boolean(),
    createdAt: v.number(),
  }).index("by_clerk_subject", ["clerkSubject"]),

  tools: defineTable({
    ownerId: v.string(), // Clerk subject of the lender
    ownerName: v.string(),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    // Listings are soft-deleted so request history stays readable for audit.
    active: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_active", ["active"]),

  requests: defineTable({
    toolId: v.id("tools"),
    ownerId: v.string(),
    borrowerId: v.string(),
    borrowerEmail: v.string(),
    borrowerName: v.string(),
    // Calendar dates (UTC), YYYY-MM-DD.
    startDate: v.string(),
    endDate: v.string(),
    status: requestStatusValidator,
    reminderStatus: reminderStatusValidator,
    lastReminderAt: v.optional(v.number()),
    reminderKey: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status", ["status"]),

  automationEvents: defineTable({
    requestId: v.id("requests"),
    toolId: v.id("tools"),
    type: v.string(),
    message: v.string(),
    createdAt: v.number(),
  }).index("by_request", ["requestId"]),
});
