// PLACEHOLDER for offline imports and tests.
// `npx convex dev` replaces this with a generated object whose properties are
// real function references. This Proxy resolves any path (api.tools.create,
// internal.requests.recordReminderInternal, ...) so code and tests can import
// the symbols before a deployment exists.

function makeReference(path) {
  const target = function convexReference() {};
  return new Proxy(target, {
    get(_target, property) {
      if (property === "then") return undefined; // not a thenable
      if (property === Symbol.toPrimitive) return () => path.join(".");
      if (property === "toString" || property === "toJSON" || property === "valueOf") {
        return () => path.join(".");
      }
      if (property === "name") return path.join(".");
      if (property === "length") return 0;
      if (property === Symbol.iterator) return undefined;
      return makeReference([...path, String(property)]);
    },
    apply() {
      return undefined;
    },
  });
}

export const api = makeReference(["api"]);
export const internal = makeReference(["internal"]);
