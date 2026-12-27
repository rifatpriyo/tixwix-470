import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { button, onlyTheStandIn } from "./support";

// The stand-in sends no email. It asks these addresses for the code 123456.
test.beforeAll(({ request }) => onlyTheStandIn(request));

test("registers with the code from the email, also after coming back", async ({
  page,
}) => {
  const email = `needs-code-${randomUUID().slice(0, 8)}@example.test`;
  const password = `${randomUUID()}Aa1!`;
  const code = page.getByLabel("Code", { exact: true });
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Nusrat Jahan");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Create account").click();
  await expect(page.getByText(email)).toBeVisible();

  // Signing in before the code leads to the same step.
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeFocused();

  await button(page, "Send a new code").click();
  await expect(page.getByText("a new one is on its way")).toBeVisible();
  await code.fill("000000");
  await button(page, "Confirm").click();
  await expect(page.getByText("This code is wrong or too old.")).toBeVisible();
  await code.fill("123 456");
  await button(page, "Confirm").click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
