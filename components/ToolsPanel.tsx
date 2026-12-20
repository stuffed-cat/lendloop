"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { TOOL_CATEGORIES, type ToolCategory } from "../lib/constants";
import type { ProfileView, ToolView } from "../lib/types";
import { RequestForm } from "./RequestForm";
import { ToolForm } from "./ToolForm";
import { ToolList } from "./ToolList";

type CategoryFilter = ToolCategory | "all";

/**
 * Authenticated board: every active tool with availability, filterable by
 * category, plus the "list a tool" and "request to borrow" forms.
 */
export function ToolsPanel({ profile }: { profile: ProfileView }) {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [showAddForm, setShowAddForm] = useState(false);
  const [requestTool, setRequestTool] = useState<ToolView | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const tools = useQuery(
    api.tools.listAuthenticated,
    category === "all" ? {} : { category },
  ) as ToolView[] | undefined;

  return (
    <div>
      <div className="panel-toolbar">
        <p>
          Every tool on the board, with today&rsquo;s availability. Tools currently on loan can
          still be requested for future dates.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowAddForm((open) => !open)}
          aria-expanded={showAddForm}
        >
          {showAddForm ? "Close form" : "List a tool"}
        </button>
      </div>

      {notice ? (
        <p className="alert alert-success" role="status">
          {notice}
        </p>
      ) : null}

      {showAddForm ? (
        <ToolForm
          key="create"
          mode="create"
          onDone={() => {
            setShowAddForm(false);
            setNotice("Your tool is now on the board.");
          }}
          onCancel={() => setShowAddForm(false)}
        />
      ) : null}

      {requestTool ? (
        <RequestForm
          key={requestTool._id}
          tool={requestTool}
          onDone={() => {
            setNotice(
              `Request sent to ${requestTool.ownerName}. You'll get an update when they respond.`,
            );
            setRequestTool(null);
          }}
          onCancel={() => setRequestTool(null)}
        />
      ) : null}

      <div className="filter-row" role="group" aria-label="Filter tools by category">
        <button
          type="button"
          className="filter-pill"
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
        >
          All
        </button>
        {TOOL_CATEGORIES.map((option) => (
          <button
            key={option}
            type="button"
            className="filter-pill"
            aria-pressed={category === option}
            onClick={() => setCategory(option)}
          >
            {option}
          </button>
        ))}
      </div>

      {tools === undefined ? (
        <p className="loading">Loading tools…</p>
      ) : tools.length === 0 ? (
        <div className="empty">
          <strong>No tools in this category yet.</strong>
          Try another category, or list one yourself with the button above.
        </div>
      ) : (
        <ToolList
          tools={tools}
          actions={(tool) =>
            tool.ownerId === profile.clerkSubject ? (
              <span className="field-hint">This is your listing.</span>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-small"
                disabled={requestTool?._id === tool._id}
                onClick={() => {
                  setNotice(null);
                  setRequestTool(tool);
                }}
              >
                {requestTool?._id === tool._id ? "Request dates open above" : "Request to borrow"}
              </button>
            )
          }
        />
      )}
    </div>
  );
}
