import type { Id } from "../convex/_generated/dataModel";
import type { ReminderStatus, RequestStatus, Role, ToolCategory, ToolCondition } from "./constants";

/** Client-side view types mirroring what the Convex queries return. */

export interface PublicToolView {
  name: string;
  category: ToolCategory;
}

export interface ToolView {
  _id: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
  ownerId: string;
  ownerName: string;
  trustedLender: boolean;
  availabilityStatus: "available" | "lent";
}

export interface RequestView {
  _id: Id<"requests">;
  toolId: Id<"tools">;
  toolName: string;
  ownerId: string;
  ownerName: string;
  borrowerId: string;
  borrowerName: string;
  borrowerEmail: string;
  startDate: string;
  endDate: string;
  status: RequestStatus;
  reminderStatus: ReminderStatus;
  lastReminderAt?: number;
  reminderKey?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProfileView {
  _id: Id<"users">;
  clerkSubject: string;
  email: string;
  name: string;
  role: Role;
  trustedLender: boolean;
  createdAt: number;
}

export interface AutomationEventView {
  _id: Id<"automationEvents">;
  type: string;
  message: string;
  createdAt: number;
}
