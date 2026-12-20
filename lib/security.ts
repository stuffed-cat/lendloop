/**
 * HMAC request signing shared by LendLoop tests and documentation.
 *
 * Scheme (identical in Convex, n8n and automation.ts):
 *   x-timestamp: unix seconds as a decimal string
 *   x-signature: hex( HMAC-SHA256( secret, `${timestamp}.${rawBody}` ) )
 *
 * Receivers reject missing/invalid timestamps, timestamps more than
 * maxSkewSeconds away from their clock (default 300), malformed signatures,
 * and signatures that do not match the exact raw request body. Signature
 * comparison is constant-time.
 *
 * Only Web Crypto primitives are used, so this module runs in browsers, Node,
 * and Convex's V8 runtime.
 */

const encoder = new TextEncoder();
const HEX_SIGNATURE = /^[0-9a-f]{64}$/i;
const DIGITS_ONLY = /^\d+$/;
const DEFAULT_MAX_SKEW_SECONDS = 300;

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/** Constant-time comparison of two equal-length lowercase hex strings. */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

export interface VerifyPayloadOptions {
  /** Reject timestamps further than this from `now` (default 300). */
  maxSkewSeconds?: number;
  /** Override the current unix time in seconds (useful in tests). */
  now?: number;
}

/** Sign the raw payload exactly as it will be sent over the wire. */
export async function signPayload(secret: string, timestamp: string, body: string): Promise<string> {
  if (!secret) throw new Error("HMAC secret is required");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return bytesToHex(new Uint8Array(signature));
}

/**
 * Verify a signed request. Returns false (never throws) for malformed input,
 * a bad signature, a missing secret, or a timestamp outside the allowed skew.
 */
export async function verifyPayload(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  options: VerifyPayloadOptions = {},
): Promise<boolean> {
  if (!secret) return false;
  if (!DIGITS_ONLY.test(timestamp)) return false;
  if (!HEX_SIGNATURE.test(signature)) return false;

  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds)) return false;

  const now = options.now ?? Math.floor(Date.now() / 1000);
  const maxSkewSeconds = options.maxSkewSeconds ?? DEFAULT_MAX_SKEW_SECONDS;
  if (!Number.isFinite(now) || !Number.isFinite(maxSkewSeconds) || maxSkewSeconds < 0) return false;
  // Reject both stale and far-future timestamps (helps contain replay windows).
  if (Math.abs(now - timestampSeconds) > maxSkewSeconds) return false;

  const expected = await signPayload(secret, timestamp, body);
  return timingSafeEqualHex(expected, signature.toLowerCase());
}
