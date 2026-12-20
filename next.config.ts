import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep build traces inside this project even if a parent directory has its
  // own lockfile (Next otherwise guesses a workspace root above the project).
  outputFileTracingRoot: path.resolve(process.cwd()),
};

export default nextConfig;
