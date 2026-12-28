import { expect, test } from "@playwright/test";
import { faults } from "../support/axe";

// The production build, signed out. Pages behind an account are scanned in
// tests/flow/accessibility.spec.ts, and every state of a screen in tests/lab.
const pages = {
  home: "/",
  "explore events": "/events",
  "an empty search": "/events?q=nothing-has-this-name",
  "sign in": "/login",
  "create account": "/register",
  "forgot password": "/forgot-password",
  help: "/help",
  terms: "/terms",
  privacy: "/privacy",
  "a ticket offer": "/transfers/11111111-1111-4111-8111-111111111111",
  "a page that does not exist": "/no-such-page",
};
for (const [name, path] of Object.entries(pages))
  for (const theme of ["dark", "light"])
    test(`${name} has no accessibility faults with the lights ${theme === "dark" ? "down" : "up"}`, async ({
      page,
      baseURL,
    }) => {
      await page
        .context()
        .addCookies([{ name: "tixwix-lights", value: theme, url: baseURL! }]);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await faults(page)).toEqual([]);
    });
