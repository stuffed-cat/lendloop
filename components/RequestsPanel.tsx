"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { formatDateRange, formatRelativeTime, statusLabel } from "../lib/format";
import { messageOf } from "../lib/errors";
import type { RequestView } from "../lib/types";
import { AutomationActivity } from "./AutomationActivity";

/**
 * Shared request list.
 * - "outgoing": requests the signed-in user sent (read-only).
 * - "incoming": requests on the user's tools, with approve / decline / returned actions.
 */
export function RequestsPanel({ variant }: { variant: "outgoing" | "incoming" }) {
  const outgoing = useQuery(
    api.requests.listMine,
    variant === "outgoing" ? {} : "skip",
  ) as RequestView[] | undefined;
  const incoming = useQuery(
    api.requests.listIncoming,
    variant === "incoming" ? {} : "skip",
  ) as RequestView[] | undefined;
  const requests = variant === "outgoing" ? outgoing : incoming;

  const decide = useMutation(api.requests.decide);
  const markReturned = useMutation(api.requests.markReturned);

  const [busyId, setBusyId] = useState<Id<"requests"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function runAction(
    requestId: Id<"requests">,
    action: () => Promise<unknown>,
    successMessage: string,
  ) {
    setError(null);
    setNotice(null);
    setBusyId(requestId);
    try {
      await action();
      setNotice(successMessage);
    } catch (caught) {
      setError(messageOf(caught, "We couldn't update this request. Please try again."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="panel-toolbar">
        <p>
          {variant === "outgoing"
            ? "Requests you've sent to tool owners. You'll see each decision here."
            : "Requests on tools you own. Approve or decline pending ones, and mark approved loans as returned once you have the tool back."}
        </p>
      </div>

      {notice ? (
        <p className="alert alert-success" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}

      {requests === undefined ? (
        <p className="loading">Loading requests…</p>
      ) : requests.length === 0 ? (
        <div className="empty">
          {variant === "outgoing" ? (
            <>
              <strong>You haven&rsquo;t requested any tools yet.</strong>
              Browse the board and request something you need for a few days.
            </>
          ) : (
            <>
              <strong>No one has requested your tools yet.</strong>
              When someone does, you&rsquo;ll see it here to approve or decline.
            </>
          )}
        </div>
      ) : (
        <div className="stack">
          {requests.map((request) => {
            const busy = busyId === request._id;
            return (
              <article key={request._id} className="card request-card">
                <div className="request-head">
                  <div>
                    <h3 className="request-title">{request.toolName}</h3>
                    <p className="request-sub">
                      {variant === "outgoing"
                        ? `Owner: ${request.ownerName}`
                        : `Borrower: ${request.borrowerName} (${request.borrowerEmail})`}
                    </p>
                  </div>
                  <span className={`badge badge-${request.status}`}>
                    {statusLabel(request.status)}
                  </span>
                </div>

                <p className="request-dates">
                  <strong>Dates:</strong> {formatDateRange(request.startDate, request.endDate)}
                </p>

                {request.reminderStatus !== "none" && request.lastReminderAt ? (
                  <p className="request-note">
                    Overdue reminder {request.reminderStatus === "sent" ? "sent" : "failed"}{" "}
                    {formatRelativeTime(request.lastReminderAt)}.
                  </p>
                ) : null}

                {variant === "incoming" ? (
                  request.status === "pending" ? (
                    <div className="request-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            request._id,
                            () => decide({ requestId: request._id, decision: "approved" }),
                            "Request approved. The borrower has been notified.",
                          )
                        }
                      >
                        {busy ? "Working…" : "Approve"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            request._id,
                            () => decide({ requestId: request._id, decision: "declined" }),
                            "Request declined. The borrower has been notified.",
                          )
                        }
                      >
                        Decline
                      </button>
                    </div>
                  ) : request.status === "approved" ? (
                    <div className="request-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            request._id,
                            () => markReturned({ requestId: request._id }),
                            "Loan marked as returned. Thanks for closing the loop.",
                          )
                        }
                      >
                        {busy ? "Working…" : "Mark as returned"}
                      </button>
                    </div>
                  ) : (
                    <p className="request-note">
                      {request.status === "returned"
                        ? "This loan is closed."
                        : "This request was declined."}
                    </p>
                  )
                ) : request.status === "pending" ? (
                  <p className="request-note">Waiting for the owner to respond.</p>
                ) : request.status === "approved" ? (
                  <p className="request-note">
                    Approved — arrange the hand-off with {request.ownerName}.
                  </p>
                ) : request.status === "returned" ? (
                  <p className="request-note">Returned. This loan is closed.</p>
                ) : (
                  <p className="request-note">The owner declined this request.</p>
                )}

                <AutomationActivity requestId={request._id} />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
