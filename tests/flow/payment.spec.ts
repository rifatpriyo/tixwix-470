import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { apiAs, reserve } from "./api";
import {
  button,
  fits,
  onlyTheStandIn,
  payNow,
  person,
  ready,
  seed,
  signIn,
  standIn,
} from "./support";

// Paying as a buyer sees it: the code for the whole site, a refusal, another way
// to pay, the receipt and the money back. The real app on an embedded database.
test.beforeAll(({ request }) => onlyTheStandIn(request));
test.beforeEach(({ page }) => {
  test.slow();
  return page.emulateMedia({ reducedMotion: "reduce" });
});

test("a buyer uses SOSB, is declined, pays another way, and gets a refund", async ({
  page,
  request,
}) => {
  const event = await seed(request);
  const customer = person(event, "customer");
  const buyer = await apiAs(request, customer);
  const booking = await reserve(buyer, event.slug, { seats: ["A1", "A2"] });
  await signIn(page, customer);
  await page.goto(`/checkout/${booking.id}`);
  await ready(page);
  await page.getByLabel("Promo code", { exact: true }).fill("sosb");
  await button(page, "Apply").click();
  await expect(page.getByText("SOSB takes BDT 700 off.")).toBeVisible();
  await page.getByRole("checkbox", { name: /I accept the/ }).check();
  await button(page, "Continue to payment").click();
  await expect(
    page.getByText(
      "Test mode: no money is charged, and the tickets are not valid at the venue.",
    ),
  ).toBeVisible();
  await page.getByRole("radio", { name: /Card ending 0002/ }).check();
  await expect(payNow(page)).toHaveText(/^Pay BDT\s300\.00$/);
  await payNow(page).click();
  await expect(page.getByText("The bank declined this card.")).toBeVisible();
  await expect(
    page.getByText(/Nothing was charged, and your tickets are still held/),
  ).toBeVisible();
  await button(page, "Try another way to pay").click();
  await page.getByRole("tab", { name: "Bank account" }).click();
  await payNow(page).click();
  await expect(page.getByText("Payment confirmed")).toBeVisible();
  await expect(
    page.getByText("Paid with bank account ending 1111"),
  ).toBeVisible();

  await page.getByRole("link", { name: "View receipt" }).click();
  await expect(page).toHaveURL(new RegExp(`/checkout/${booking.id}/receipt$`));
  const receipt = page.getByRole("main");
  for (const text of [
    /TWR-[0-9A-F]{8}/,
    "Main A1",
    "Main A2",
    "SOSB",
    /BDT\s300\.00/,
    /Bank account ending 1111/,
    "Test mode: not valid at the venue.",
  ])
    await expect(receipt).toContainText(text);
  await expect(button(page, "Print or save as PDF")).toBeVisible();
  await fits(page);

  await page.goto(`/checkout/${booking.id}/tickets`);
  await ready(page);
  await page.getByRole("checkbox", { name: /Main A1/ }).check();
  await button(page, "Review cancellation").click();
  await button(page, "Confirm cancellation").click();
  await expect(
    page.getByText("Refunded · BDT 150 · 1 ticket", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Back to bank account ending 1111/),
  ).toBeVisible();
  await page.goto(`/checkout/${booking.id}/receipt`);
  await expect(receipt).toContainText(/BDT\s150\.00/);

  // Nobody else gets the receipt.
  await page.context().clearCookies();
  await signIn(page, person(event, "other"));
  await page.goto(`/checkout/${booking.id}/receipt`);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page.getByText(/TWR-|Main A2/)).toHaveCount(0);
});

test("an administrator signs in with a name instead of an address", async ({
  page,
  request,
}) => {
  const name = `box.office-${randomUUID().slice(0, 8)}`;
  const password = `${randomUUID()}Aa1!`;
  const made = await request.post(`${standIn}/auth/v1/admin/users`, {
    headers: { apikey: "sb_secret_standin" },
    data: {
      email: `${name}@example.com`,
      password,
      user_metadata: { display_name: "Box Office" },
    },
  });
  const { id } = await made.json();
  await request.post(`${standIn}/stand-in/sql`, {
    data: {
      sql: `insert into public.user_roles(user_id, role) values ('${id}', 'admin')`,
    },
  });
  await signIn(page, { role: "admin", id, email: name, password });
  await page.goto("/admin/settlements");
  await expect(
    page.getByRole("heading", { level: 1, name: "Settlements" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Workspace" })
      .getByRole("link", { name: "Settlements" }),
  ).toBeVisible();
});
