import { expect, test } from "@playwright/test";
import { fakeCamera } from "../support/camera";
import {
  another,
  button,
  fits,
  onlyTheStandIn,
  person,
  seat,
  seed,
  signIn,
} from "./support";

test.beforeAll(({ request }) => onlyTheStandIn(request));

test("a host creates an event, corrects it and sees it published", async ({
  page: host,
  browser,
  request,
}) => {
  const people = await seed(request);
  const title = `Rain Songs ${people.event_id.slice(0, 8)}`;
  await host.emulateMedia({ reducedMotion: "reduce" });
  await signIn(host, person(people, "host"));
  await host.goto("/host");
  await host.getByRole("link", { name: "Create event", exact: true }).click();
  const field = (label: string) => host.getByLabel(label, { exact: true });

  // Leaving with something typed asks first, and going drops it.
  await field("Event title").fill("Never saved");
  await host
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Host dashboard" })
    .click();
  await button(host, "Leave and lose them").click();
  await expect(host).toHaveURL(/\/host$/);
  await host.getByRole("link", { name: "Create event", exact: true }).click();
  await expect(field("Event title")).toHaveValue("");

  await field("Event title").fill(title);
  await button(host, "Save draft").click();
  await expect(host).toHaveURL(/\/host\/events\/[0-9a-f-]+$/);
  await expect(host.getByRole("status")).toContainText("Draft saved");
  const editor = host.url();
  const id = editor.split("/").pop()!;
  await field("Description").fill("Songs about rain, played under a tin roof.");
  await field("Category").selectOption("concert");
  await field("Starts at (Asia/Dhaka)").fill("2099-03-01T19:00");
  await field("Ends at (Asia/Dhaka)").fill("2099-03-01T22:00");
  await field("Venue name").fill("Tin Roof Hall");
  await field("City").fill("Sylhet");
  await field("Venue address").fill("Zindabazar");
  await field("Ticket category").fill("Hall seat");
  await field("Ticket price (BDT)").fill("300");
  await field("Capacity").fill("6");
  await button(host, "Save draft").click();
  await expect(host.getByRole("status")).toContainText("Draft saved");

  // Two rows of three.
  const hall = host.getByRole("region", { name: "Seating" });
  await hall.getByRole("spinbutton", { name: "Rows", exact: true }).fill("2");
  await hall.getByRole("spinbutton", { name: "Seats per row" }).fill("3");
  await expect(hall.getByText("6 seats. The most is 600.")).toBeVisible();
  await button(host, "Assign seating").click();
  await expect(hall.getByText("Seating saved.")).toBeVisible();
  await button(host, "Submit for review").click();
  await expect(host.getByRole("status")).toContainText("Submitted");
  await expect(host.getByRole("status")).toBeFocused();

  const admin = await another(browser, person(people, "admin"));
  await admin.goto("/admin/events");
  await admin.getByRole("link", { name: title, exact: true }).click();
  await expect(
    admin.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await admin
    .getByLabel("Feedback", { exact: true })
    .fill("Which floor is the hall on?");
  await button(admin, "Request changes").click();
  await expect(
    admin.getByRole("heading", { name: "Sent back with your feedback." }),
  ).toBeFocused();

  // It is the first thing the host sees.
  await host.goto("/host");
  const waiting = host.getByRole("article").first();
  await expect(waiting).toContainText(title);
  await expect(waiting).toContainText("Which floor is the hall on?");
  await waiting.getByRole("link").first().click();
  await expect(host).toHaveURL(editor);
  await field("Venue address").fill("Zindabazar, second floor");
  await button(host, "Save draft").click();
  await expect(host.getByRole("status")).toContainText("Draft saved");
  await button(host, "Submit for review").click();
  await expect(host.getByRole("status")).toContainText("Submitted");

  await admin.goto(`/admin/events/${id}`);
  await button(admin, "Approve and publish").click();
  await expect(
    admin.getByRole("heading", { name: /^Published\./ }),
  ).toBeFocused();
  await admin.context().close();

  await host.goto("/host");
  await host
    .getByRole("article")
    .filter({ hasText: title })
    .getByRole("link", { name: title, exact: true })
    .click();
  // It opens beside the work, in a tab of its own.
  const [visitor] = await Promise.all([
    host.context().waitForEvent("page"),
    host.getByRole("link", { name: /View public page/ }).click(),
  ]);
  await expect(visitor.getByText("Zindabazar, second floor")).toBeVisible();
  await expect(visitor.getByRole("grid").getByRole("button")).toHaveCount(6);
});

test.describe("at the door, on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  test("lets a ticket in by camera once, and by code never again", async ({
    page: door,
    browser,
    request,
  }) => {
    const event = await seed(request);
    const buyer = await another(browser, person(event, "customer"));
    await buyer.goto(`/events/${event.slug}`);
    await seat(buyer, "A1").click();
    await seat(buyer, "A2").click();
    await button(buyer, "Continue to checkout").click();
    await buyer
      .getByRole("checkbox", { name: /I accept the refund policy/ })
      .check();
    await button(buyer, "Start demo payment").click();
    await button(buyer, "Simulate success").click();
    await expect(buyer.getByText("Demo payment confirmed")).toBeVisible();
    const booking = new URL(buyer.url()).pathname.split("/")[2];
    const { tickets } = await (
      await buyer.request.get(`/api/reservations/${booking}/tickets`)
    ).json();
    await buyer.context().close();

    await signIn(door, person(event, "host"));
    // Somebody may be faster than the page's script. The code stays out of the
    // address then, and out of every log.
    await door.route(/\.js/, async (route) => {
      await new Promise((next) => setTimeout(next, 2000));
      await route.continue().catch(() => {});
    });
    await door.goto("/check-in", { waitUntil: "commit" });
    await door.getByLabel("Ticket code").fill("TOO-EARLY");
    await button(door, "Check in").tap({ noWaitAfter: true });
    await door.waitForTimeout(1000);
    expect(door.url()).not.toContain("TOO-EARLY");
    await door.unrouteAll({ behavior: "ignoreErrors" });
    await door.goto(`/check-in?event=${event.event_id}`);
    await fits(door);
    const camera = await fakeCamera(door);
    await button(door, "Scan QR code").tap();
    await camera.hold(tickets[0].code);
    await expect(door.getByText("Entry accepted.")).toBeVisible();
    await camera.hold(tickets[1].code);
    await expect(door.locator("[data-tone]")).toContainText(
      "2 let in on this device",
    );
    await button(door, "Enter code").tap();

    // Typed as it is printed, with dashes and in small letters.
    await door
      .getByLabel("Ticket code")
      .fill(tickets[0].code.toLowerCase().match(/.{4}/g).join("-"));
    await button(door, "Check in").tap();
    await expect(
      door.getByText("This ticket was already checked in."),
    ).toBeVisible();
    await button(door, "Continue").tap();

    await door.getByLabel("Session (Asia/Dhaka)").selectOption({ index: 1 });
    await button(door, "Check in").tap();
    await expect(
      door.getByText("This ticket belongs to another session."),
    ).toBeVisible();
    await button(door, "Continue").tap();
    await door.getByLabel("Ticket code").fill("NOT-A-TICKET");
    await button(door, "Check in").tap();
    await expect(
      door.getByText("This ticket is invalid or canceled."),
    ).toBeVisible();
  });
});
