"use client";

import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { formatRelativeTime } from "../lib/format";
import type { AutomationEventView } from "../lib/types";

/**
 * Recent automation activity for one loan. Convex enforces that only the
 * borrower, the tool owner, or an admin may read it.
 */
export function AutomationActivity({ requestId }: { requestId: Id<"requests"> }) {
  const events = useQuery(api.requests.listActivity, { requestId }) as
    | AutomationEventView[]
    | undefined;

  if (events === undefined) return null;
  if (events.length === 0) {
    return <p className="request-note">No automation activity yet.</p>;
  }

  const latest = events[0];
  return (
    <details className="activity">
      <summary>
        Automation activity ({events.length}) · latest {formatRelativeTime(latest.createdAt)}
      </summary>
      <ul className="activity-list">
        {events.map((event) => (
          <li key={event._id}>
            <span className="activity-message">{event.message}</span>
            <span className="activity-time" title={new Date(event.createdAt).toISOString()}>
              {formatRelativeTime(event.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
