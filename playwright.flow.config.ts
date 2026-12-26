import { defineConfig, devices } from "@playwright/test";
import { standInEnv } from "./tests/support/stand-in-env.mjs";

// Buys, uses and refunds tickets in the real app. The database is embedded, and
// tests/support/stand-in.mjs answers in place of Supabase, so no project, key
// or .env.local is used. This is not a test against Supabase itself.
//
// It needs the development server for itself: a production build has the address
// of the project built in. Stop `npm run dev` first.
const site = "http://127.0.0.1:3100";
const standIn = "http://127.0.0.1:54390";
const model = "http://127.0.0.1:54392";
export default defineConfig({
  testDir: "./tests/flow",
  // It needs another database: see playwright.flow-older.config.ts.
  testIgnore: "older-database.spec.ts",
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
      // The assistant's as well, so that no test asks the real DeepSeek.
      env: {
        ...standInEnv(site, standIn),
        DEEPSEEK_API_KEY: "only-for-the-fake",
        DEEPSEEK_API_URL: model,
      },
    },
    {
      command: "node tests/support/fake-deepseek.mjs 54392",
      url: model,
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
