import { ConvexError } from "convex/values";

/**
 * Turn an error thrown by a Convex mutation into a sentence a neighbor can
 * read. Expected errors are ConvexError with a string payload; everything else
 * falls back to a neutral message rather than leaking internals.
 */
export function messageOf(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (error instanceof ConvexError && typeof error.data === "string" && error.data.trim()) {
    return error.data;
  }
  if (error instanceof Error && error.message.trim() && error.message !== "Server Error") {
    return error.message;
  }
  return fallback;
}
