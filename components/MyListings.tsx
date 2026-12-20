"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { messageOf } from "../lib/errors";
import type { ProfileView, ToolView } from "../lib/types";
import { ToolForm } from "./ToolForm";
import { ToolList } from "./ToolList";

/** The signed-in user's own active listings, with inline edit and remove. */
export function MyListings({ profile }: { profile: ProfileView }) {
  const tools = useQuery(api.tools.listAuthenticated, {}) as ToolView[] | undefined;
  const removeTool = useMutation(api.tools.remove);

  const [editing, setEditing] = useState<ToolView | null>(null);
  const [confirmingId, setConfirmingId] = useState<Id<"tools"> | null>(null);
  const [busyId, setBusyId] = useState<Id<"tools"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const mine = tools?.filter((tool) => tool.ownerId === profile.clerkSubject) ?? [];

  async function handleRemove(toolId: Id<"tools">) {
    setError(null);
    setBusyId(toolId);
    try {
      await removeTool({ toolId });
      setConfirmingId(null);
      if (editing?._id === toolId) setEditing(null);
      setNotice("Listing removed. Its request history is kept.");
    } catch (caught) {
      setError(messageOf(caught, "We couldn't remove this listing. Please try again."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="panel-toolbar">
        <p>
          {tools === undefined
            ? "Loading your listings…"
            : mine.length === 0
              ? "You haven't listed any tools yet."
              : `You have ${mine.length} active listing${mine.length === 1 ? "" : "s"}.`}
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

      {editing ? (
        <ToolForm
          key={editing._id}
          mode="edit"
          tool={editing}
          onDone={() => {
            setEditing(null);
            setNotice("Listing updated.");
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      {tools === undefined ? (
        <p className="loading">Loading your listings…</p>
      ) : mine.length === 0 ? (
        <div className="empty">
          <strong>No listings yet.</strong>
          Head to &ldquo;Browse tools&rdquo; and use &ldquo;List a tool&rdquo; to add your first one.
        </div>
      ) : (
        <ToolList
          tools={mine}
          actions={(tool) =>
            confirmingId === tool._id ? (
              <>
                <span className="field-hint" style={{ alignSelf: "center" }}>
                  Remove this listing?
                </span>
                <button
                  type="button"
                  className="btn btn-danger btn-small"
                  disabled={busyId === tool._id}
                  onClick={() => void handleRemove(tool._id)}
                >
                  {busyId === tool._id ? "Removing…" : "Yes, remove"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={busyId === tool._id}
                  onClick={() => setConfirmingId(null)}
                >
                  Keep it
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => {
                    setNotice(null);
                    setConfirmingId(null);
                    setEditing(tool);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-small"
                  onClick={() => {
                    setNotice(null);
                    setEditing(null);
                    setConfirmingId(tool._id);
                  }}
                >
                  Remove
                </button>
              </>
            )
          }
        />
      )}
    </div>
  );
}
