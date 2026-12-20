import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { signPayload, verifyPayload } from "../lib/security.ts";

const SECRET = "test-only-shared-secret";
const BODY = JSON.stringify({ action: "list_overdue" });
const TIMESTAMP = "1760000000";
const NOW = 1760000000 + 60;

test("signPayload matches the documented hex HMAC-SHA256 scheme", async () => {
  const expected = createHmac("sha256", SECRET).update(`${TIMESTAMP}.${BODY}`).digest("hex");
  assert.equal(await signPayload(SECRET, TIMESTAMP, BODY), expected);
});

test("verifyPayload accepts a fresh, correctly signed request", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature, { now: NOW }), true);
});

test("verifyPayload is case-insensitive for hex signatures", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature.toUpperCase(), { now: NOW }), true);
});

test("verifyPayload rejects a tampered body", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  const tampered = JSON.stringify({ action: "list_overdue", extra: 1 });
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, tampered, signature, { now: NOW }), false);
});

test("verifyPayload rejects a signature made with a different secret", async () => {
  const signature = await signPayload("some-other-secret", TIMESTAMP, BODY);
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature, { now: NOW }), false);
});

test("verifyPayload rejects a signature for a different timestamp", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  assert.equal(await verifyPayload(SECRET, "1760000001", BODY, signature, { now: NOW }), false);
});

test("verifyPayload enforces the 300 second skew window in both directions", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  const ts = Number(TIMESTAMP);

  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature, { now: ts + 300 }), true);
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature, { now: ts - 300 }), true);
  // Older than 300 seconds (stale / replay window closed).
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature, { now: ts + 301 }), false);
  // Far-future timestamps are rejected too.
  assert.equal(await verifyPayload(SECRET, TIMESTAMP, BODY, signature, { now: ts - 301 }), false);
});

test("verifyPayload accepts the default now clock and a custom window", async () => {
  const now = Math.floor(Date.now() / 1000);
  const timestamp = String(now);
  const signature = await signPayload(SECRET, timestamp, BODY);
  assert.equal(await verifyPayload(SECRET, timestamp, BODY, signature), true);
  assert.equal(await verifyPayload(SECRET, timestamp, BODY, signature, { maxSkewSeconds: 0 }), true);
  assert.equal(
    await verifyPayload(SECRET, timestamp, BODY, signature, { now: now + 10, maxSkewSeconds: 0 }),
    false,
  );
});

test("verifyPayload rejects malformed timestamps", async () => {
  for (const badTimestamp of ["", "abc", "-1", "1.5", " 1760000000", "1760000000 ", "1e9"]) {
    const signature = createHmac("sha256", SECRET).update(`${badTimestamp}.${BODY}`).digest("hex");
    assert.equal(
      await verifyPayload(SECRET, badTimestamp, BODY, signature, { now: NOW }),
      false,
      `timestamp should be rejected: ${JSON.stringify(badTimestamp)}`,
    );
  }
});

test("verifyPayload rejects malformed or wrong-length signatures", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  for (const bad of ["", "deadbeef", signature.slice(0, 63), `${signature}0`, `${signature}zz`, "xyz".repeat(21) + "x"]) {
    assert.equal(
      await verifyPayload(SECRET, TIMESTAMP, BODY, bad, { now: NOW }),
      false,
      `signature should be rejected: ${bad}`,
    );
  }
});

test("verifyPayload rejects everything when no secret is configured", async () => {
  const signature = await signPayload(SECRET, TIMESTAMP, BODY);
  assert.equal(await verifyPayload("", TIMESTAMP, BODY, signature, { now: NOW }), false);
});

test("signPayload refuses an empty secret", async () => {
  await assert.rejects(() => signPayload("", TIMESTAMP, BODY), /secret/i);
});
