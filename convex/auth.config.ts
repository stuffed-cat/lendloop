// Clerk authenticates users in the Next.js app and issues a JWT for Convex.
// Create a Clerk JWT template named "convex" with `aud: "convex"`, then set
// CLERK_JWT_ISSUER_DOMAIN in the Convex deployment environment.
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
