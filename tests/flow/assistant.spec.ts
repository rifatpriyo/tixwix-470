import { expect, test } from "@playwright/test";
import { apiAs, buy } from "./api";
import {
  another,
  button,
  fits,
  onlyTheStandIn,
  person,
  ready,
  seed,
  signIn,
} from "./support";

test.beforeAll(({ request }) => onlyTheStandIn(request));

test("a host's rule answers a question, and a refund is confirmed in the chat", async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const event = await seed(request);
  const customer = person(event, "customer");
  const { booking } = await buy(await apiAs(request, customer), event.slug, {
    seats: ["A1", "A2"],
  });

  const host = await another(browser, person(event, "host"));
  await host.goto(`/host/events/${event.event_id}`);
  await host.getByRole("link", { name: "Questions and rules" }).click();
  await expect(
    host.getByRole("heading", { name: "No entries yet" }),
  ).toBeVisible();
  await ready(host);
  await host.getByLabel("Kind").selectOption("Rule");
  await host.getByLabel("Title").fill("Umbrellas");
  await host.getByLabel("Text", { exact: true }).fill("Leave them outside.");
  await button(host, "Save as draft").click();
  const entry = host.getByRole("listitem").filter({ hasText: "Umbrellas" });
  await expect(entry).toContainText("Draft");

  // A draft is not a source, so there is nothing to show.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, customer);
  await page.goto(`/checkout/${booking}/tickets`);
  await ready(page);
  const chat = page.getByRole("dialog", { name: "TixWix assistant" });
  const ask = async (question: string) => {
    await chat.getByLabel("Your question").fill(question);
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByLabel("Your question")).toHaveValue("");
  };
  await button(page, "Chat with the assistant").click();
  await expect(chat).toContainText("Hello sir, how can I help you?");
  await ask("Are umbrellas fine?");
  await expect(chat).toContainText("Sorry sir, I do not have that information");
  await expect(
    chat.getByRole("button", { name: "Write a complaint" }),
  ).toBeVisible();

  await entry.getByRole("button", { name: /^Publish/ }).click();
  await expect(entry).toContainText("Published");
  await host.context().close();
  await ask("And now, are umbrellas fine?");
  await expect(chat.getByRole("log")).toContainText("Leave them outside.");
  await expect(chat.getByRole("listitem")).toHaveText(["Umbrellas"]);

  await ask("I want a refund");
  await chat.getByRole("button", { name: "Choose tickets to refund" }).click();
  const confirm = chat.getByRole("button", { name: "Confirm refund" });
  await expect(confirm).toBeDisabled();
  await chat.getByRole("checkbox", { name: /^Main A2/ }).check();
  await expect(chat.getByText("You get back BDT 500")).toBeVisible();
  await confirm.click();
  await expect(
    chat.getByRole("heading", { name: "Your refund" }),
  ).toBeFocused();
  // The real state, and the booking's own list says the same.
  await expect(chat.getByText("Refunded · BDT 500")).toBeVisible();
  await expect(
    page.getByText("Refunded · BDT 500 · 1 ticket", { exact: true }),
  ).toBeVisible();
  await fits(page);

  // The same conversation goes on, on a page about no event.
  await page.goto("/help");
  await button(page, "Chat with the assistant").click();
  await expect(chat.getByRole("log")).toContainText("Leave them outside.");
  await ask("Where do I type a promo?");
  await expect(chat.getByRole("log")).toContainText("typed in at checkout");
  await ask("Thank you!");
  await expect(chat.getByRole("log")).toContainText("You are welcome, sir.");

  // It is gone for whoever comes next.
  const kept = () => page.evaluate(() => sessionStorage.getItem("tixwix:chat"));
  expect(await kept()).toContain("umbrellas");
  await page.context().clearCookies();
  await page.goto("/help");
  await expect.poll(kept).toBeNull();
  await button(page, "Chat with the assistant").click();
  await expect(chat.getByRole("link", { name: "sign in" })).toBeVisible();
  await expect(chat).not.toContainText("Leave them outside.");
});
