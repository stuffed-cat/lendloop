// PLACEHOLDER for offline typechecking and tests.
// Running `npx convex dev` regenerates convex/_generated/ and replaces this
// file with the real runtime wrappers. Do not edit by hand after that.

/** Minimal stand-in for a Convex function definition. */
const identity = (definition) => definition;

export const query = identity;
export const mutation = identity;
export const internalQuery = identity;
export const internalMutation = identity;
export const internalAction = identity;
export const action = identity;
export const httpAction = identity;
