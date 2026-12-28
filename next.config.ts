import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const config: NextConfig = {
  poweredByHeader: false,
  // src/services/share-image.tsx reads these while it runs. The build does not
  // see that, and Vercel only uploads what the build lists.
  outputFileTracingIncludes: {
    "/events/*/opengraph-image": [
      "./node_modules/@fontsource/geist/files/geist-latin-{500,700}-normal.woff",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            // The browser fixes this policy when a document loads, and
            // client-side navigation keeps the first document's policy. Hosts
            // reach /check-in from other pages, so every page must allow the
            // camera for this origin. The browser still asks before using it.
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

// The design lab (src/app/lab) uses `page.lab.tsx` and `route.lab.ts`. Only the
// development server knows those names, so production builds leave the lab out
// and answer /lab with a 404.
const development: NextConfig = {
  ...config,
  // The README and APP_URL use this address. Next only trusts "localhost", and
  // pages opened anywhere else load but never become interactive.
  allowedDevOrigins: ["127.0.0.1"],
  pageExtensions: ["lab.tsx", "lab.ts", "tsx", "ts"],
  async rewrites() {
    return {
      beforeFiles: [
        {
          // Fixture events have ids that start with "1ab"; see lab/fixtures.ts.
          source: "/api/event-posters/:id(1ab[0-9a-f-]+)",
          destination: "/lab/poster/:id",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default function nextConfig(phase: string) {
  return phase === PHASE_DEVELOPMENT_SERVER ? development : config;
}
