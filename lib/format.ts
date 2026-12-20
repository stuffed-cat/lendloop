/** Human-friendly date and time formatting for the UI. Dates are UTC calendar days. */

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function toUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

/** "May 5, 2026" from a YYYY-MM-DD date. Falls back to the raw value if invalid. */
export function formatDate(isoDate: string): string {
  const date = toUtcDate(isoDate);
  return Number.isNaN(date.getTime()) ? isoDate : DATE_FORMAT.format(date);
}

/** "May 5 – May 8, 2026" (or one date when start and end match). */
export function formatDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatDate(startDate);
  return `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

/** "just now", "4 minutes ago", "2 days ago", then an absolute date. */
export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const elapsed = Math.max(0, now - timestamp);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatDate(new Date(timestamp).toISOString().slice(0, 10));
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  returned: "Returned",
  available: "Available",
  lent: "On loan",
};

/** Friendly label for a request status or availability value. */
export function statusLabel(value: string): string {
  return STATUS_LABELS[value] ?? value;
}
