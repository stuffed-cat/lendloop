"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { UserButton, useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { AdminPanel } from "../../components/AdminPanel";
import { MyListings } from "../../components/MyListings";
import { RequestsPanel } from "../../components/RequestsPanel";
import { ToolsPanel } from "../../components/ToolsPanel";
import { messageOf } from "../../lib/errors";
import type { ProfileView } from "../../lib/types";

type TabId = "tools" | "listings" | "requests" | "incoming" | "admin";
type SyncState = "idle" | "syncing" | "done" | "error";

const TAB_LABELS: Record<TabId, string> = {
  tools: "Browse tools",
  listings: "My listings",
  requests: "My requests",
  incoming: "Incoming requests",
  admin: "Admin",
};

/**
 * The signed-in home. Middleware keeps signed-out visitors away; Clerk guards
 * this page, then users.sync creates/updates the matching Convex profile.
 */
export default function DashboardPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const sync = useMutation(api.users.sync);

  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [syncError, setSyncError] = useState("");
  const inFlight = useRef(false);
  const [activeTab, setActiveTab] = useState<TabId>("tools");

  const runSync = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSyncState("syncing");
    setSyncError("");
    sync({})
      .then(() => {
        setSyncState("done");
      })
      .catch((caught: unknown) => {
        inFlight.current = false;
        setSyncError(
          messageOf(caught, "We couldn't finish setting up your account. Please try again."),
        );
        setSyncState("error");
      });
  }, [sync]);

  // Sync once per mount (the ref also keeps React Strict Mode's double effect
  // from firing two profile writes).
  useEffect(() => {
    if (isLoaded && isSignedIn) runSync();
  }, [isLoaded, isSignedIn, runSync]);

  // "skip" until sync has succeeded, so the profile query never runs before
  // the users row exists.
  const profile = useQuery(
    api.users.current,
    syncState === "done" ? {} : "skip",
  ) as ProfileView | undefined;

  const isAdmin = profile?.role === "admin";
  const effectiveTab: TabId = activeTab === "admin" && !isAdmin ? "tools" : activeTab;
  const tabs: TabId[] = ["tools", "listings", "requests", "incoming"];
  if (isAdmin) tabs.push("admin");

  let content: React.ReactNode;
  if (!isLoaded || (isSignedIn && syncState !== "error" && (syncState !== "done" || !profile))) {
    content = <p className="loading">Loading your dashboard…</p>;
  } else if (!isSignedIn) {
    content = (
      <>
        <p className="alert alert-info">You need to be signed in to open the dashboard.</p>
        <Link href="/sign-in" className="btn btn-primary">
          Sign in
        </Link>
      </>
    );
  } else if (syncState === "error") {
    content = (
      <>
        <h1>We couldn&rsquo;t open your dashboard</h1>
        <p className="alert alert-error" role="alert">
          {syncError}
        </p>
        <div className="request-actions">
          <button type="button" className="btn btn-primary" onClick={() => runSync()}>
            Try again
          </button>
          <Link href="/" className="btn btn-secondary">
            Back to the home page
          </Link>
        </div>
      </>
    );
  } else {
    const profileReady = profile as ProfileView;
    const firstName = profileReady.name.trim().split(/\s+/)[0] || "neighbor";
    content = (
      <>
        <div className="dashboard-head">
          <div>
            <h1>Hi, {firstName}.</h1>
            <p>Manage your tools, requests, and loans in one place.</p>
          </div>
          <div className="dashboard-head-badges">
            {isAdmin ? <span className="badge badge-admin">Admin</span> : null}
            {profileReady.trustedLender ? (
              <span className="badge badge-trusted">Trusted lender</span>
            ) : null}
          </div>
        </div>

        <nav className="tabs" role="tablist" aria-label="Dashboard sections">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`tab-${tab}`}
              aria-selected={effectiveTab === tab}
              aria-controls={`panel-${tab}`}
              className="tab"
              onClick={() => setActiveTab(tab)}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </nav>

        <section
          role="tabpanel"
          id={`panel-${effectiveTab}`}
          aria-labelledby={`tab-${effectiveTab}`}
        >
          {effectiveTab === "tools" ? <ToolsPanel profile={profileReady} /> : null}
          {effectiveTab === "listings" ? <MyListings profile={profileReady} /> : null}
          {effectiveTab === "requests" ? <RequestsPanel variant="outgoing" /> : null}
          {effectiveTab === "incoming" ? <RequestsPanel variant="incoming" /> : null}
          {effectiveTab === "admin" && isAdmin ? <AdminPanel /> : null}
        </section>
      </>
    );
  }

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden="true">
              L
            </span>
            LendLoop
          </Link>
          <div className="header-actions">
            {isLoaded && isSignedIn ? (
              <>
                {profile ? <span className="header-note">{profile.email}</span> : null}
                <UserButton />
              </>
            ) : null}
          </div>
        </div>
      </header>
      <main className="container dashboard-main">{content}</main>
    </>
  );
}
