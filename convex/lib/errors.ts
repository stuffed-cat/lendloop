import { ConvexError } from "convex/values";

/**
 * Throw an expected, user-facing error. ConvexError data is safe to show to
 * the client, unlike plain Error messages which Convex redacts in production.
 */
export function fail(message: string): never {
  throw new ConvexError(message);
}
