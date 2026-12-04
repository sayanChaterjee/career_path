import { join } from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// One .env for the whole monorepo: Next.js only reads env files from its own
// folder by default, so load the repo-root ones too (apps/web values still win).
loadEnvConfig(join(process.cwd(), "../.."));

// The browser only ever talks to this origin. /api/* is proxied to the Express
// API server-side, so auth cookies stay first-party and no CORS is needed.
const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
  },
};

export default nextConfig;
