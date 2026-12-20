"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { messageOf } from "../lib/errors";
import { formatDateRange, formatRelativeTime, statusLabel } from "../lib/format";
import type { RequestView, ToolView } from "../lib/types";

interface LenderRow {
  ownerId: string;
  ownerName: string;
  trustedLender: boolean;
  listings: number;
}

/**
 * Admin-only tools. Every query and mutation here re-checks the admin role in
 * Convex; this component is only rendered for admins as a convenience.
 */
export function AdminPanel() {
  const loans = useQuery(api.requests.listAll, {}) as RequestView[] | undefined;
  const tools = useQuery(api.tools.listAuthenticated, {}) as ToolView[] | undefined;
  const removeTool = useMutation(api.tools.remove);
  const setTrustedLender = useMutation(api.users.setTrustedLender);

  const [confirmingToolId, setConfirmingToolId] = useState<Id<"tools"> | null>(null);
  const [busyToolId, setBusyToolId] = useState<Id<"tools"> | null>(null);
  const [busyLenderId, setBusyLenderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const lenderMap = new Map<string, LenderRow>();
  for (const tool of tools ?? []) {
    const existing = lenderMap.get(tool.ownerId);
    if (existing) {
      existing.listings += 1;
      existing.trustedLender = existing.trustedLender || tool.trustedLender;
    } else {
      lenderMap.set(tool.ownerId, {
        ownerId: tool.ownerId,
        ownerName: tool.ownerName,
        trustedLender: tool.trustedLender,
        listings: 1,
      });
    }
  }
  const lenders = [...lenderMap.values()].sort((a, b) =>
    a.ownerName.localeCompare(b.ownerName),
  );

  async function handleRemove(toolId: Id<"tools">) {
    setError(null);
    setNotice(null);
    setBusyToolId(toolId);
    try {
      await removeTool({ toolId });
      setConfirmingToolId(null);
      setNotice("Listing removed. Its request history and loan records are kept.");
    } catch (caught) {
      setError(messageOf(caught, "We couldn't remove this listing. Please try again."));
    } finally {
      setBusyToolId(null);
    }
  }

  async function handleTrusted(lender: LenderRow) {
    const trusted = !lender.trustedLender;
    setError(null);
    setNotice(null);
    setBusyLenderId(lender.ownerId);
    try {
      await setTrustedLender({ clerkSubject: lender.ownerId, trusted });
      setNotice(
        trusted
          ? `${lender.ownerName} is now marked as a trusted lender.`
          : `${lender.ownerName} is no longer marked as a trusted lender.`,
      );
    } catch (caught) {
      setError(messageOf(caught, "We couldn't update this lender. Please try again."));
    } finally {
      setBusyLenderId(null);
    }
  }

  return (
    <div>
      <div className="panel-toolbar">
        <p>
          Review every loan, remove any listing, and mark lenders you trust. Removing a listing
          hides it from the board but keeps its history for the audit trail.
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

      <section className="admin-section" aria-labelledby="admin-loans-heading">
        <h3 id="admin-loans-heading">All loans</h3>
        {loans === undefined ? (
          <p className="loading">Loading all loans…</p>
        ) : loans.length === 0 ? (
          <div className="empty">
            <strong>No loans yet.</strong>
            Requests will appear here as soon as someone asks to borrow a tool.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Tool</th>
                  <th scope="col">Borrower</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Dates</th>
                  <th scope="col">Status</th>
                  <th scope="col">Reminder</th>
                </tr>
              </thead>
              <tbody>
                {loans.map((loan) => (
                  <tr key={loan._id}>
                    <td className="cell-wrap">{loan.toolName}</td>
                    <td className="cell-wrap">
                      {loan.borrowerName}
                      <br />
                      <span className="field-hint">{loan.borrowerEmail}</span>
                    </td>
                    <td className="cell-wrap">{loan.ownerName}</td>
                    <td className="cell-wrap">{formatDateRange(loan.startDate, loan.endDate)}</td>
                    <td>
                      <span className={`badge badge-${loan.status}`}>{statusLabel(loan.status)}</span>
                    </td>
                    <td className="cell-wrap">
                      {loan.reminderStatus === "none" ? (
                        "—"
                      ) : (
                        <>
                          {loan.reminderStatus === "sent" ? "Sent" : "Failed"}
                          {loan.lastReminderAt
                            ? ` ${formatRelativeTime(loan.lastReminderAt)}`
                            : ""}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-section" aria-labelledby="admin-listings-heading">
        <h3 id="admin-listings-heading">Listings</h3>
        {tools === undefined ? (
          <p className="loading">Loading listings…</p>
        ) : tools.length === 0 ? (
          <div className="empty">
            <strong>No active listings.</strong>
            Nothing is on the board right now.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Tool</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Availability</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tools.map((tool) => {
                  const busy = busyToolId === tool._id;
                  const confirming = confirmingToolId === tool._id;
                  return (
                    <tr key={tool._id}>
                      <td className="cell-wrap">
                        {tool.name}
                        <br />
                        <span className="field-hint">{tool.category}</span>
                      </td>
                      <td className="cell-wrap">
                        {tool.ownerName}
                        {tool.trustedLender ? (
                          <>
                            {" "}
                            <span className="badge badge-trusted">Trusted lender</span>
                          </>
                        ) : null}
                      </td>
                      <td>
                        <span className={`badge badge-${tool.availabilityStatus}`}>
                          {statusLabel(tool.availabilityStatus)}
                        </span>
                      </td>
                      <td>
                        {confirming ? (
                          <div className="request-actions" style={{ marginTop: 0 }}>
                            <button
                              type="button"
                              className="btn btn-danger btn-small"
                              disabled={busy}
                              onClick={() => void handleRemove(tool._id)}
                            >
                              {busy ? "Removing…" : "Confirm remove"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              disabled={busy}
                              onClick={() => setConfirmingToolId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-danger btn-small"
                            onClick={() => {
                              setNotice(null);
                              setConfirmingToolId(tool._id);
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-section" aria-labelledby="admin-lenders-heading">
        <h3 id="admin-lenders-heading">Lenders</h3>
        <p className="field-hint" style={{ marginBottom: 12 }}>
          Lenders with at least one active listing appear here.
        </p>
        {tools === undefined ? (
          <p className="loading">Loading lenders…</p>
        ) : lenders.length === 0 ? (
          <div className="empty">
            <strong>No lenders to show yet.</strong>
            Lenders appear once they have an active listing.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Lender</th>
                  <th scope="col">Active listings</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {lenders.map((lender) => {
                  const busy = busyLenderId === lender.ownerId;
                  return (
                    <tr key={lender.ownerId}>
                      <td className="cell-wrap">{lender.ownerName}</td>
                      <td>{lender.listings}</td>
                      <td>
                        {lender.trustedLender ? (
                          <span className="badge badge-trusted">Trusted lender</span>
                        ) : (
                          <span className="badge">Standard</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          disabled={busy}
                          onClick={() => void handleTrusted(lender)}
                        >
                          {busy
                            ? "Working…"
                            : lender.trustedLender
                              ? "Remove trusted status"
                              : "Mark as trusted lender"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
