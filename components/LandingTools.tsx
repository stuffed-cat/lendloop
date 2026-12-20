"use client";

import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { PublicToolView } from "../lib/types";

/**
 * Public board: names and categories only. The Convex query itself strips
 * owner and id fields, so no private detail ever reaches this component.
 */
export function LandingTools() {
  const tools = useQuery(api.tools.listPublic, {}) as PublicToolView[] | undefined;

  if (tools === undefined) {
    return <p className="loading">Checking the board…</p>;
  }

  if (tools.length === 0) {
    return (
      <div className="empty">
        <strong>Nothing on the board right now.</strong>
        Sign in and list a tool to get things started.
      </div>
    );
  }

  return (
    <ul className="public-tools">
      {tools.map((tool) => (
        <li key={`${tool.name}-${tool.category}`} className="public-tool">
          <span className="public-tool-name">{tool.name}</span>
          <span className="badge badge-category">{tool.category}</span>
        </li>
      ))}
    </ul>
  );
}
