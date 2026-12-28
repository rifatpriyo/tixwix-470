import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { button, onlyTheStandIn, person, seed, signIn } from "./support";

// The stand-in sends no email. The code is always 123456.
test.beforeAll(({ request }) => onlyTheStandIn(request));

test("leads from a taken address to a new password", async ({
  page,
  request,
}) => {
  const customer = person(await seed(request), "customer");
  const password = `${randomUUID()}Aa1!`;
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Nusrat Jahan");
  await page.getByLabel("Email address").fill(customer.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Create account").click();
  await expect(
    page.getByText("This email already has an account."),
  ).toBeVisible();

  await page.getByRole("link", { name: "choose a new password" }).click();
  await expect(button(page, "Send code")).toBeVisible();
  await page.getByLabel("Email address").fill(customer.email);
  await button(page, "Send code").click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeFocused();
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Code", { exact: true }).fill("000000");
  await button(page, "Save password").click();
  await expect(page.getByText("This code is wrong or too old.")).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill("123456");
  await button(page, "Save password").click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.context().clearCookies();
  await signIn(page, { ...customer, password });
});
