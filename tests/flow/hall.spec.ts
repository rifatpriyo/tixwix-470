import { expect, test } from "@playwright/test";
import {
  another,
  button,
  onlyTheStandIn,
  person,
  seed,
  signIn,
} from "./support";

test.beforeAll(({ request }) => onlyTheStandIn(request));

test("a hall of 400 seats is made, reviewed, booked and checked in", async ({
  page: host,
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const people = await seed(request);
  const title = `Two Storeys ${people.event_id.slice(0, 8)}`;
  await host.emulateMedia({ reducedMotion: "reduce" });
  await signIn(host, person(people, "host"));
  await host.goto("/host/events/new");
  const field = (label: string) => host.getByLabel(label, { exact: true });
  await field("Event title").fill(title);
  await field("Description").fill("A play for a house with a balcony.");
  await field("Category").selectOption("other");
  await field("Starts at (Asia/Dhaka)").fill("2099-04-01T19:00");
  await field("Ends at (Asia/Dhaka)").fill("2099-04-01T21:00");
  await field("Venue name").fill("Old Playhouse");
  await field("City").fill("Dhaka");
  await field("Venue address").fill("Bailey Road");
  await field("Ticket category").fill("Stalls seat");
  await field("Ticket price (BDT)").fill("300");
  await button(host, "Save draft").click();
  await expect(host).toHaveURL(/\/host\/events\/[0-9a-f-]+$/);
  await expect(host.getByRole("status")).toContainText("Draft saved");
  const editor = host.url();
  const id = editor.split("/").pop()!;

  // From the template, with one price added and a few seats kept back.
  const seating = host.getByRole("region", { name: "Seating" });
  await seating.getByRole("button", { name: /^Theatre with balcony/ }).click();
  await seating.getByLabel("Amount 2 (BDT)").fill("250");
  await button(host, "Block seats").click();
  await seating
    .getByRole("button", { name: "Stalls N10, available", exact: true })
    .click();
  await button(host, "Assign seating").click();
  await expect(seating.getByText("Seating saved.")).toBeVisible();
  // Nobody has to count: the hall fills in the capacity.
  await expect(field("Capacity")).toHaveValue("279");
  await button(host, "Submit for review").click();
  await expect(host.getByRole("status")).toContainText("Submitted");

  const admin = await another(browser, person(people, "admin"));
  await admin.goto(`/admin/events/${id}`);
  const hall = admin.getByRole("region", { name: "The hall" });
  await expect(hall).toContainText("400 seats, 399 of them for sale");
  await expect(hall).toContainText("BDT 250, 120 seats");
  await expect(hall.locator("[data-seat]")).toHaveCount(400);
  await button(admin, "Approve and publish").click();
  await expect(
    admin.getByRole("heading", { name: /^Published\./ }),
  ).toBeFocused();
  await admin.context().close();

  await host.reload();
  const page = await host
    .getByRole("link", { name: /View public page/ })
    .getAttribute("href");
  const buyer = await another(browser, person(people, "customer"));
  await buyer.goto(page!);
  const seat = (name: string, state = "available") =>
    buyer.getByRole("button", { name: `${name}, ${state}`, exact: true });
  await expect(seat("Stalls N10", "not for sale")).toBeVisible();
  await buyer
    .getByRole("group", { name: "Go to a section" })
    .getByRole("button", { name: "Balcony 120 free" })
    .click();
  await seat("Balcony B7").click();
  await seat("Stalls H10").click();
  await button(buyer, "Continue to checkout").click();
  await buyer
    .getByRole("checkbox", { name: /I accept the refund policy/ })
    .check();
  await expect(buyer.getByRole("main")).toContainText("Balcony B7");
  await expect(buyer.getByRole("main")).toContainText("BDT 550");
  await button(buyer, "Start demo payment").click();
  await button(buyer, "Simulate success").click();
  await expect(buyer.getByText("Demo payment confirmed")).toBeVisible();
  const booking = new URL(buyer.url()).pathname.split("/")[2];
  const { tickets } = await (
    await buyer.request.get(`/api/reservations/${booking}/tickets`)
  ).json();
  const upstairs = tickets.find(
    ({ label }: { label: string }) => label === "Balcony B7",
  );
  await buyer.goto(page!);
  await expect(seat("Balcony B7", "unavailable")).toBeVisible();
  await buyer.context().close();

  await host.goto(`/check-in?event=${id}`);
  await host.getByLabel("Ticket code").fill(upstairs.code);
  await button(host, "Check in").click();
  const answer = host.locator("[data-tone]");
  await expect(answer).toContainText("Entry accepted.");
  await expect(answer).toContainText("Balcony B7");
  await expect(answer).toContainText("Balcony seat");

  // From here on the hall stays, because tickets name its seats.
  await host.goto(editor);
  await expect(
    seating.getByText(/Somebody has held or booked a seat here\./),
  ).toBeVisible();
  await expect(button(host, "Replace seating")).toHaveCount(0);
});
