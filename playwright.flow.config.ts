import { defineConfig, devices } from "@playwright/test";

// Buys, uses and refunds tickets in the real app. The database is embedded, and
// tests/support/stand-in.mjs answers in place of Supabase, so no project, key
// or .env.local is used. This is not a test against Supabase itself.
//
// It needs the development server for itself: a production build has the address
// of the project built in. Stop `npm run dev` first.
const site = "http://127.0.0.1:3100";
const standIn = "http://127.0.0.1:54390";
export default defineConfig({
  testDir: "./tests/flow",
  fullyParallel: true,
  workers: 4,
  timeout: 90000,
  // The first visit to a page also compiles it.
  expect: { timeout: 15000 },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: site,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/support/stand-in.mjs 54390",
      url: `${standIn}/stand-in/calls`,
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
      url: `${site}/login`,
      reuseExistingServer: false,
      timeout: 120000,
      // These win over .env.local.
      env: {
        APP_URL: site,
        NEXT_PUBLIC_SUPABASE_URL: standIn,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_standin",
        TIXWIX_DEMO_PAYMENTS: "true",
        TIXWIX_DEMO_PAYMENT_SECRET: "only-for-the-stand-in-0123456789abcdef",
        TIXWIX_PAYMENT_SERVICE_KEY: "sb_secret_standin",
        TIXWIX_WORKER_SERVICE_KEY: "sb_secret_standin",
      },
    },
  ],
});
