"use client";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="auth-page">
      <div className="card" style={{ maxWidth: 460 }}>
        <h1 style={{ marginTop: 0, fontSize: "1.4rem" }}>Something went wrong</h1>
        <p style={{ color: "var(--muted)" }}>
          We couldn&rsquo;t load this page. Check your connection and try again.
        </p>
        <p role="alert" className="alert alert-error" style={{ marginBottom: 16 }}>
          {error.message || "Unexpected error"}
        </p>
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          Try again
        </button>
      </div>
    </main>
  );
}
