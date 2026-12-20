import Link from "next/link";
import { SignedIn, SignedOut } from "@clerk/nextjs";
import { LandingTools } from "../components/LandingTools";

export default function LandingPage() {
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
          <nav className="header-actions" aria-label="Account">
            <SignedOut>
              <Link href="/sign-in" className="btn btn-secondary btn-small">
                Sign in
              </Link>
              <Link href="/sign-up" className="btn btn-primary btn-small">
                Create an account
              </Link>
            </SignedOut>
            <SignedIn>
              <Link href="/dashboard" className="btn btn-primary btn-small">
                Open dashboard
              </Link>
            </SignedIn>
          </nav>
        </div>
      </header>

      <main>
        <div className="container">
          <section className="hero">
            <p className="eyebrow">Neighborhood tool library</p>
            <h1>Borrow what you need. Lend what you don&rsquo;t.</h1>
            <p className="lead">
              LendLoop is a shared tool board for your neighborhood. List the drill and the ladder
              that sit untouched in your garage, request what you need for a few days, and let the
              reminder emails handle the due dates.
            </p>
            <div className="hero-actions">
              <SignedOut>
                <Link href="/sign-in" className="btn btn-primary">
                  Sign in to lend or borrow
                </Link>
                <p className="hero-note">
                  New here?{" "}
                  <Link href="/sign-up" className="btn-link">
                    Create an account
                  </Link>{" "}
                  in a minute.
                </p>
              </SignedOut>
              <SignedIn>
                <Link href="/dashboard" className="btn btn-primary">
                  Open your dashboard
                </Link>
                <p className="hero-note">List a tool, request one, or manage your loans.</p>
              </SignedIn>
            </div>
          </section>

          <section className="section" aria-labelledby="available-heading">
            <div className="section-head">
              <div>
                <h2 id="available-heading">Available right now</h2>
                <p>Names and categories only — sign in to see details and request dates.</p>
              </div>
            </div>
            <LandingTools />
          </section>

          <section className="section" aria-labelledby="how-heading">
            <div className="section-head">
              <div>
                <h2 id="how-heading">How LendLoop works</h2>
                <p>Three small steps, no group chat required.</p>
              </div>
            </div>
            <div className="tool-grid">
              <article className="card">
                <h3 className="tool-name">1. List a tool</h3>
                <p className="tool-description">
                  Add the name, category, condition, and a short description. You stay in control of
                  every request that comes in.
                </p>
              </article>
              <article className="card">
                <h3 className="tool-name">2. Request dates</h3>
                <p className="tool-description">
                  Pick the days you need. LendLoop blocks overlapping requests, so two people never
                  reserve the same tool at once.
                </p>
              </article>
              <article className="card">
                <h3 className="tool-name">3. Hand off and return</h3>
                <p className="tool-description">
                  When the owner approves, arrange the hand-off. The owner marks the loan as
                  returned, and automated reminders cover any overdue date.
                </p>
              </article>
            </div>
          </section>
        </div>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>LendLoop is a fictional neighborhood tool-lending service.</span>
          <span>The public board never shows who owns a tool.</span>
        </div>
      </footer>
    </>
  );
}
