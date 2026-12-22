import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open } from "./open";

const screens = [
  "home",
  "home-one",
  "home-empty",
  "explore",
  "explore-filtered",
  "explore-empty",
  "explore-invalid",
  "event",
  "event-small",
  "event-general",
  "event-white-poster",
  "event-sessions",
  "event-closed",
  "hall-concert",
  "hall-concert?view=seat",
];
for (const theme of ["dark", "light"])
  for (const screen of screens)
    test(`${screen} has no accessibility faults with the lights ${theme === "dark" ? "down" : "up"}`, async ({
      page,
      baseURL,
    }) => {
      await page
        .context()
        .addCookies([{ name: "tixwix-lights", value: theme, url: baseURL! }]);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, `/lab/${screen}`);
      // Seats and prices arrive after the page.
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page })
        .exclude("nextjs-portal")
        .analyze();
      expect(
        violations.flatMap(({ id, nodes }) =>
          nodes.map(({ target, failureSummary }) => ({
            id,
            target: target.join(" "),
            failureSummary,
          })),
        ),
      ).toEqual([]);
    });
