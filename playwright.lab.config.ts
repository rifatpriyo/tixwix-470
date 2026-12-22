import { defineConfig, devices } from "@playwright/test";
// Behaviour of whole screens on the design lab's made-up events, so no database
// or account is needed. The lab only exists on the development server.
const baseURL = process.env.LAB_URL ?? "http://127.0.0.1:3000";
export default defineConfig({
  testDir: "./tests/lab",
  fullyParallel: true,
  timeout: 30000,
  // The first visit to a screen also compiles it.
  expect: { timeout: 10000 },
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1",
    url: `${baseURL}/lab`,
    reuseExistingServer: true,
    timeout: 120000,
  },
});
