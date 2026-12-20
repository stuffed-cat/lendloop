"use client";

import type { ReactNode } from "react";
import { statusLabel } from "../lib/format";
import type { ToolView } from "../lib/types";

/**
 * Card grid shared by the board and "My listings". `actions` lets each screen
 * add its own buttons (request, edit, remove) without duplicating the card.
 */
export function ToolList({
  tools,
  actions,
}: {
  tools: ToolView[];
  actions?: (tool: ToolView) => ReactNode;
}) {
  return (
    <div className="tool-grid">
      {tools.map((tool) => (
        <article key={tool._id} className="card tool-card">
          <div className="tool-card-head">
            <h3 className="tool-name">{tool.name}</h3>
            <span className={`badge badge-${tool.availabilityStatus}`}>
              {statusLabel(tool.availabilityStatus)}
            </span>
          </div>

          <div className="tool-meta">
            <span className="badge badge-category">{tool.category}</span>
            <span className="badge">Condition: {tool.condition}</span>
          </div>

          <p className="tool-description">{tool.description}</p>

          <p className="tool-owner">
            <span>Listed by {tool.ownerName}</span>
            {tool.trustedLender ? <span className="badge badge-trusted">Trusted lender</span> : null}
          </p>

          {actions ? <div className="tool-actions">{actions(tool)}</div> : null}
        </article>
      ))}
    </div>
  );
}
