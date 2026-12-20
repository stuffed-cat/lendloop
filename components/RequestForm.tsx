"use client";

import { useId, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import { addDaysIso, isValidIsoDate, todayIso } from "../lib/availability";
import { messageOf } from "../lib/errors";
import type { ToolView } from "../lib/types";

/**
 * Date-range form for one tool. The Convex mutation repeats every check
 * (valid dates, not in the past, no overlap with pending/approved requests).
 */
export function RequestForm({
  tool,
  onDone,
  onCancel,
}: {
  tool: Pick<ToolView, "_id" | "name" | "ownerName">;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const createRequest = useMutation(api.requests.create);
  const fieldId = useId();
  const today = todayIso();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDaysIso(today, 2));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      setError("Choose both a start date and an end date.");
      return;
    }
    if (startDate > endDate) {
      setError("The end date must be on or after the start date.");
      return;
    }
    if (startDate < today) {
      setError("The start date can't be in the past.");
      return;
    }

    setSending(true);
    try {
      await createRequest({ toolId: tool._id, startDate, endDate });
      onDone?.();
    } catch (caught) {
      setError(messageOf(caught, "We couldn't send your request. Please try again."));
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h3>Request to borrow &ldquo;{tool.name}&rdquo;</h3>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form-grid">
        <div className="field">
          <label htmlFor={`${fieldId}-start`}>Start date</label>
          <input
            id={`${fieldId}-start`}
            name="startDate"
            type="date"
            value={startDate}
            min={today}
            onChange={(event) => setStartDate(event.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={`${fieldId}-end`}>End date</label>
          <input
            id={`${fieldId}-end`}
            name="endDate"
            type="date"
            value={endDate}
            min={startDate || today}
            onChange={(event) => setEndDate(event.target.value)}
            required
          />
        </div>
      </div>

      <p className="field-hint" style={{ marginBottom: 12 }}>
        {tool.ownerName} will get a notification and can approve or decline. Dates are
        inclusive, so the tool is yours through the end date.
      </p>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={sending}>
          {sending ? "Sending…" : "Send request"}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={sending}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}
