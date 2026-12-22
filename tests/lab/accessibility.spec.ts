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
  "event-theatre",
  "event-full",
  "event-general",
  "event-white-poster",
  "event-sessions",
  "event-closed",
  "event-seat-lost",
  "event-sold-out",
  "checkout-pending",
  "checkout-last-minutes",
  "checkout-paying",
  "checkout-failed",
  "checkout-expired",
  "checkout-review",
  "checkout-session-canceled",
  "checkout-confirmed",
  "tickets-valid",
  "tickets-refund",
  "tickets-uncertain",
  "tickets-rescheduled",
  "tickets-canceled",
  "my-tickets",
  "waitlist",
  "hall-concert",
  "hall-concert?view=seat",
  "account",
  "account-new",
  "account-partly",
  "inbox",
  "host-application",
  "host-application-pending",
  "host-application-rejected",
  "host-application-approved",
  "host",
  "host-empty",
  "editor-new",
  "editor-draft",
  "editor-changes",
  "editor-locked",
  "editor-hall",
  "editor-booked",
  "editor-basic",
  "operations",
  "operations-over",
  "promos",
  "promos-empty",
  "admin-events",
  "admin-events-empty",
  "admin-event",
  "admin-event-thin",
  "admin-event-hall",
  "admin-applications",
  "admin-application",
  "admin-payments",
  "admin-refunds",
  "check-in",
  "check-in-other-day",
  "check-in-empty",
  "check-in-results",
  "work-loading",
  "work-error",
  "work-missing",
];
/** Halls of 400 to 600 seats. The page is quick, but the scan looks at each seat. */
const bigHalls = [
  "event-theatre",
  "event-full",
  "editor-hall",
  "editor-booked",
  "admin-event-hall",
];
for (const theme of ["dark", "light"])
  for (const screen of screens)
    test(`${screen} has no accessibility faults with the lights ${theme === "dark" ? "down" : "up"}`, async ({
      page,
      baseURL,
    }) => {
      test.slow(bigHalls.includes(screen), "many seats to scan");
      await page
        .context()
        .addCookies([{ name: "tixwix-lights", value: theme, url: baseURL! }]);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, `/lab/${screen}`);
      // Seats and prices arrive after the page.
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page })
        .exclude("nextjs-portal")
        // The placeholder makes room for a page, which brings its own heading.
        .disableRules(screen === "work-loading" ? ["page-has-heading-one"] : [])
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
