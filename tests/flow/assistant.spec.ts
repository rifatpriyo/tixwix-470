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
  const chat = page.getByRole("region", { name: "Ask the assistant" });
  const ask = async (question: string) => {
    await chat.getByLabel("Your question").fill(question);
    await chat.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(chat.getByLabel("Your question")).toHaveValue("");
  };
  await ask("Are umbrellas fine?");
  await expect(chat).toContainText("does not cover that");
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
  await expect(chat.getByText("processing · BDT 500")).toBeVisible();
  // The real state, also when it changes.
  await ready(page);
  await button(page, "Simulate failure").click();
  await expect(chat.getByText("failed · BDT 500")).toBeVisible();
  await fits(page);
});
