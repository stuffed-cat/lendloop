/**
 * Pure, isomorphic date/availability helpers.
 *
 * All dates in LendLoop are calendar dates (YYYY-MM-DD) interpreted in UTC.
 * ISO date strings sort lexicographically, which makes range checks cheap and
 * timezone-independent. These helpers are used by Convex functions and tests.
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export type LoanAvailability = "available" | "lent";

export interface LoanLike {
  status: string;
  startDate: string;
  endDate: string;
}

/** True only for real calendar dates in YYYY-MM-DD form. */
export function isValidIsoDate(value: string): boolean {
  if (!DATE_ONLY.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isoDateToUtcMs(value: string): number {
  if (!isValidIsoDate(value)) {
    throw new RangeError(`Invalid ISO date: ${value}`);
  }
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Today's UTC calendar date as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Add days to a YYYY-MM-DD date. Negative values subtract days. */
export function addDaysIso(date: string, days: number): string {
  if (!Number.isFinite(days)) throw new RangeError("days must be a finite number");
  const shifted = new Date(isoDateToUtcMs(date) + Math.trunc(days) * MS_PER_DAY);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Inclusive overlap check: two ranges overlap if either starts on or before
 * the other ends. Adjacent ranges ([a,b] and [b+1,c]) do NOT overlap.
 */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  if (!isValidIsoDate(aStart) || !isValidIsoDate(aEnd) || !isValidIsoDate(bStart) || !isValidIsoDate(bEnd)) {
    throw new RangeError("rangesOverlap expects valid YYYY-MM-DD dates");
  }
  return aStart <= bEnd && bStart <= aEnd;
}

/** Whole days past the due date. Returns 0 when not yet overdue. */
export function daysOverdue(endDate: string, today: string): number {
  const end = isoDateToUtcMs(endDate);
  const now = isoDateToUtcMs(today);
  if (now <= end) return 0;
  return Math.round((now - end) / MS_PER_DAY);
}

/**
 * A listing is "lent" while an approved request covers today's date.
 * Pending requests, declined requests, returned loans and future approved
 * reservations do not make a tool unavailable right now.
 */
export function computeLoanAvailability(loans: readonly LoanLike[], today: string): LoanAvailability {
  if (!isValidIsoDate(today)) throw new RangeError("computeLoanAvailability expects a valid today date");
  const lentToday = loans.some(
    (loan) => loan.status === "approved" && rangesOverlap(loan.startDate, loan.endDate, today, today),
  );
  return lentToday ? "lent" : "available";
}
