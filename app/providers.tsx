"use client";

import type { ReactNode } from "react";
import { useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!convexUrl) {
  throw new Error(
    "Missing NEXT_PUBLIC_CONVEX_URL. Copy .env.example to .env.local and run `npx convex dev` to get your deployment URL.",
  );
}

// One client per browser tab; ConvexReactClient opens its connection lazily.
const convex = new ConvexReactClient(convexUrl);

/**
 * Wraps the app with Convex, authenticated by the Clerk session token that
 * Convex validates using convex/auth.config.ts.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}
