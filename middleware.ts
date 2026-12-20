import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Only the dashboard needs a signed-in user. The landing page, sign-in and
// sign-up pages stay public.
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware(async (auth, request) => {
  if (isProtectedRoute(request)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run Clerk middleware for API routes.
    "/(api|trpc)(.*)",
  ],
};
