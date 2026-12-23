import { defineConfig } from "@playwright/test";
import flow from "./playwright.flow.config";

// The same site on a database that does not have the newest migration yet, as the
// hosted one until its owner applies it. It takes the place of test:flow, so run
// one after the other.
const [standIn, site] = [flow.webServer!].flat();
// Spread, because defineConfig(flow, …) would start both databases.
export default defineConfig({
  ...flow,
  testIgnore: [],
  testMatch: "older-database.spec.ts",
  workers: 1,
  webServer: [
    {
      ...standIn,
      command: `${standIn.command} 20261224090000_ticket_transfers.sql`,
    },
    site,
  ],
});
