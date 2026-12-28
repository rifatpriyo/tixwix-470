import { expect, test } from "@playwright/test";
import { addPromo, apiAs, buy, refund, reserve } from "./api";
import {
  button,
  fits,
  onlyTheStandIn,
  payNow,
  person,
  ready,
  seed,
  signIn,
} from "./support";

test.beforeAll(({ request }) => onlyTheStandIn(request));

test("points are earned, pay for a part of the next booking and follow its refund", async ({
  page,
  request,
}) => {
  test.slow();
  const event = await seed(request);
  const customer = person(event, "customer");
  const api = await apiAs(request, customer);
  const host = await apiAs(request, person(event, "host"));
  await addPromo(host, event.event_id, "TENTH", 10);
  await buy(api, event.slug, { seats: ["A1", "A2"] });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, customer);
  await page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "My points" })
    .click();
  await expect(
    page.getByRole("region", { name: "Your balance" }),
  ).toContainText("10 points");

  // Two tickets at 250. Ten points take 10 BDT off, and 490 earn 4.
  const { id } = await reserve(api, event.slug, { tickets: 2 });
  await page.goto(`/checkout/${id}`);
  await ready(page);
  const order = page.getByRole("region", { name: "Reservation" });
  await expect(order).toContainText("This purchase earns5 points");
  await page.getByLabel("Points to use").fill("11");
  await button(page, "Use points").click();
  await expect(
    page.getByText("You can use at most 10 points for this booking."),
  ).toBeVisible();
  // A code takes their place, and they take the place of the code.
  await api.send(`reservations/${id}/promo`, { code: "TENTH" });
  await page.reload();
  await ready(page);
  await expect(order).toContainText("Discount (TENTH)");
  await page.getByLabel("Points to use").fill("10");
  await button(page, "Use points").click();
  await expect(order).toContainText("Points used (10)");
  await expect(order).toContainText("This purchase earns4 points");
  await expect(order).toContainText("Total" + "BDT 490");
  await expect(page.getByLabel("Promo code")).toHaveValue("");
  await fits(page);

  await page.getByLabel("I accept the refund policy above.").check();
  await button(page, "Continue to payment").click();
  await page.getByRole("tab", { name: "Mobile wallet" }).click();
  await page.getByRole("radio", { name: /Wallet ending 0009/ }).check();
  await payNow(page).click();
  await expect(
    page.getByText("This wallet does not have enough balance."),
  ).toBeVisible();
  await button(page, "Try another way to pay").click();
  await payNow(page).click();
  await expect(
    page.getByRole("heading", { name: "Your tickets are ready" }),
  ).toBeVisible();
  await expect(order).toContainText("This purchase earned4 points");

  const { tickets } = (await api.send(`reservations/${id}/tickets`)).body;
  await refund(api, id, tickets[0].id);
  await page.goto("/dashboard/points");
  // Half of the money came back: 5 points return and 2 are taken away.
  await expect(
    page.getByRole("region", { name: "Your balance" }),
  ).toContainText("7 points");
  const history = page.getByRole("table", { name: "History of your points" });
  for (const line of [
    /Returned after a refund.*\+5/,
    /Taken back after a refund.*−2/,
    /Used.*−10/,
    /Earned.*\+4/,
    /Earned.*\+10/,
  ])
    await expect(history.getByRole("row", { name: line })).toHaveCount(1);
  await fits(page);
});
