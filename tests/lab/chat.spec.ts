import { expect, test, type Page } from "@playwright/test";
import { faults } from "../support/axe";
import { fits, open } from "./open";

const start = (page: Page) =>
  page.getByRole("button", { name: "Chat with the assistant" });
const chat = (page: Page) =>
  page.getByRole("dialog", { name: "TixWix assistant" });
const field = (page: Page) => chat(page).getByLabel("Your question");

test("greets, answers, and goes on after a reload", async ({ page }) => {
  await open(page, "/lab/chat");
  await start(page).click();
  await expect(chat(page)).toContainText("Hello sir, how can I help you?");
  await expect(field(page)).toBeFocused();
  await field(page).fill("When does it start?");
  await field(page).press("Enter");
  await expect(chat(page)).toContainText("It starts at 7 pm");
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toBeFocused();
  expect(await faults(page)).toEqual([]);

  await field(page).press("Escape");
  await expect(chat(page)).toBeHidden();
  await expect(start(page)).toBeFocused();

  await open(page, "/lab/chat");
  await start(page).click();
  await expect(chat(page)).toContainText("It starts at 7 pm");
  await chat(page).getByRole("button", { name: "New chat" }).click();
  await expect(chat(page)).not.toContainText("It starts at 7 pm");
  await expect(field(page)).toBeFocused();
  await fits(page);
});

test("says sorry, and offers the events it names", async ({ page }) => {
  await open(page, "/lab/chat");
  await start(page).click();
  await field(page).fill("What does the singer eat?");
  await chat(page).getByRole("button", { name: "Send" }).click();
  await expect(chat(page)).toContainText(
    "Sorry sir, I do not have that information.",
  );
  await field(page).fill("নায়কের প্রিয় রং কী?");
  await field(page).press("Enter");
  await expect(chat(page)).toContainText("দুঃখিত স্যার");
  await field(page).fill("");
  await chat(page).getByRole("button", { name: "New chat" }).click();
  await chat(page)
    .getByRole("button", { name: "Which events are coming up?" })
    .click();
  await chat(page).locator('a[href^="/events/"]').first().click();
  await expect(page).toHaveURL(/\/lab\/event\?slug=/);
});

test("a refund is chosen under the answer", async ({ page }) => {
  await open(page, "/lab/chat-booking");
  await start(page).click();
  await expect(chat(page)).toContainText("your booking for");
  await chat(page)
    .getByRole("button", { name: "Can I get my money back?" })
    .click();
  await chat(page)
    .getByRole("button", { name: "Choose tickets to refund" })
    .click();
  await expect(
    chat(page).getByRole("heading", { name: "Get your money back" }),
  ).toBeFocused();
  expect(await faults(page)).toEqual([]);
  await fits(page);
  await chat(page).getByRole("button", { name: "Not now" }).click();
  await expect(field(page)).toBeFocused();
});

test("no connection keeps the question", async ({ page }) => {
  await open(page, "/lab/chat?answer=offline");
  await start(page).click();
  await field(page).fill("Where is it?");
  await field(page).press("Enter");
  await expect(chat(page).getByRole("alert")).toContainText("Sorry sir.");
  await expect(field(page)).toHaveValue("Where is it?");
});

test("somebody signed out is led to signing in and back", async ({ page }) => {
  await open(page, "/lab/chat-signed-out#assistant");
  await expect(chat(page)).toContainText("Hello sir, how can I help you?");
  await expect(
    chat(page).getByRole("link", { name: "sign in" }),
  ).toHaveAttribute("href", /next=.*%23assistant$/);
  await expect(field(page)).toHaveCount(0);
  expect(await faults(page)).toEqual([]);
});
