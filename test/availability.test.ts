import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDaysIso,
  computeLoanAvailability,
  daysOverdue,
  isValidIsoDate,
  rangesOverlap,
  todayIso,
} from "../lib/availability.ts";

test("isValidIsoDate accepts real dates only", () => {
  assert.equal(isValidIsoDate("2026-01-01"), true);
  assert.equal(isValidIsoDate("2024-02-29"), true); // leap day
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("2026-04-31"), false);
  assert.equal(isValidIsoDate("2026-1-1"), false);
  assert.equal(isValidIsoDate("01/01/2026"), false);
  assert.equal(isValidIsoDate(""), false);
});

test("todayIso uses the UTC calendar date", () => {
  assert.equal(todayIso(new Date("2026-03-04T23:59:59Z")), "2026-03-04");
  assert.equal(todayIso(new Date("2026-03-05T00:00:00Z")), "2026-03-05");
});

test("addDaysIso crosses month and year boundaries", () => {
  assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysIso("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysIso("2024-03-01", -1), "2024-02-29");
  assert.equal(addDaysIso("2026-01-10", 0), "2026-01-10");
});

test("rangesOverlap is inclusive and handles shared boundary days", () => {
  assert.equal(rangesOverlap("2026-05-01", "2026-05-03", "2026-05-03", "2026-05-05"), true);
  assert.equal(rangesOverlap("2026-05-01", "2026-05-03", "2026-05-02", "2026-05-02"), true);
  assert.equal(rangesOverlap("2026-05-01", "2026-05-01", "2026-05-01", "2026-05-01"), true);
});

test("rangesOverlap returns false for adjacent, separate and reversed ranges", () => {
  assert.equal(rangesOverlap("2026-05-01", "2026-05-03", "2026-05-04", "2026-05-06"), false);
  assert.equal(rangesOverlap("2026-05-04", "2026-05-06", "2026-05-01", "2026-05-03"), false);
  assert.equal(rangesOverlap("2026-05-01", "2026-05-10", "2026-06-01", "2026-06-02"), false);
});

test("rangesOverlap rejects malformed dates instead of guessing", () => {
  assert.throws(() => rangesOverlap("2026-02-30", "2026-03-01", "2026-03-01", "2026-03-02"), RangeError);
  assert.throws(() => rangesOverlap("2026-03-01", "2026-03-02", "oops", "2026-03-02"), RangeError);
});

test("daysOverdue counts whole calendar days past the due date", () => {
  assert.equal(daysOverdue("2026-05-10", "2026-05-10"), 0);
  assert.equal(daysOverdue("2026-05-10", "2026-05-09"), 0);
  assert.equal(daysOverdue("2026-05-10", "2026-05-11"), 1);
  assert.equal(daysOverdue("2026-05-10", "2026-05-20"), 10);
  assert.equal(daysOverdue("2025-12-31", "2026-01-02"), 2);
});

test("computeLoanAvailability marks a tool lent only for an approved loan covering today", () => {
  const today = "2026-05-05";
  const approvedNow = [{ status: "approved", startDate: "2026-05-04", endDate: "2026-05-06" }];
  const approvedEndsToday = [{ status: "approved", startDate: "2026-05-01", endDate: "2026-05-05" }];
  const approvedStartsToday = [{ status: "approved", startDate: "2026-05-05", endDate: "2026-05-08" }];

  assert.equal(computeLoanAvailability([], today), "available");
  assert.equal(computeLoanAvailability(approvedNow, today), "lent");
  assert.equal(computeLoanAvailability(approvedEndsToday, today), "lent");
  assert.equal(computeLoanAvailability(approvedStartsToday, today), "lent");
});

test("computeLoanAvailability ignores pending, declined, returned and non-covering loans", () => {
  const today = "2026-05-05";
  const loans = [
    { status: "pending", startDate: "2026-05-05", endDate: "2026-05-05" },
    { status: "declined", startDate: "2026-05-05", endDate: "2026-05-05" },
    { status: "returned", startDate: "2026-05-01", endDate: "2026-05-04" },
    { status: "approved", startDate: "2026-05-06", endDate: "2026-05-08" }, // future reservation
    { status: "approved", startDate: "2026-05-01", endDate: "2026-05-04" }, // past and returned-by-date
  ];
  assert.equal(computeLoanAvailability(loans, today), "available");
});

test("computeLoanAvailability returns lent when any approved loan covers today", () => {
  const loans = [
    { status: "pending", startDate: "2026-05-05", endDate: "2026-05-05" },
    { status: "approved", startDate: "2026-05-02", endDate: "2026-05-06" },
  ];
  assert.equal(computeLoanAvailability(loans, "2026-05-05"), "lent");
  assert.equal(computeLoanAvailability(loans, "2026-05-07"), "available");
});

test("computeLoanAvailability rejects an invalid today value", () => {
  assert.throws(() => computeLoanAvailability([], "today"), RangeError);
});
