import { expect, test } from "@playwright/test";
import { apiAs, buy, deliverNotices } from "./api";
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

test("a complaint goes to the host, then to TixWix, and comes back decided", async ({
  page: buyer,
  browser,
  request,
}) => {
  test.slow();
  const event = await seed(request);
  const customer = person(event, "customer");
  const api = await apiAs(request, customer);
  const { booking } = await buy(api, event.slug, { seats: ["A1"] });

  await buyer.emulateMedia({ reducedMotion: "reduce" });
  await signIn(buyer, customer);
  await buyer.goto(`/checkout/${booking}/tickets`);
  await ready(buyer);
  await button(buyer, "Report the problem").click();
  await expect(buyer.getByText("Write what went wrong.")).toBeVisible();
  await buyer.getByLabel("What is it about?").selectOption("The event");
  await buyer.getByLabel("What went wrong?").fill("<b>Hall</b> was closed.");
  const opened = buyer
    .waitForResponse((reply) => reply.url().endsWith("/complaints"))
    .then((reply) => reply.json());
  await button(buyer, "Report the problem").click();
  const title = buyer.getByRole("heading", { name: /^Case \d+$/ });
  await expect(title).toBeFocused();
  const number = (await title.textContent())!;
  await expect(buyer.getByText("<b>Hall</b> was closed.")).toBeVisible();
  // One at a time, and the host has three days.
  await expect(button(buyer, "Report the problem")).toHaveCount(0);
  await expect(button(buyer, "Pass on to TixWix")).toHaveCount(0);
  await fits(buyer);

  const host = await another(browser, person(event, "host"));
  await host.goto("/host");
  await host
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("link", { name: "Complaints" })
    .click();
  const onHost = host.getByRole("listitem").filter({ hasText: number });
  await expect(onHost).toContainText("was closed.");
  expect(await host.locator("main").textContent()).not.toContain(
    customer.email,
  );
  await ready(host);
  await onHost.getByLabel("Your answer").fill("The side door was open.");
  await onHost.getByRole("button", { name: /^Send answer/ }).click();
  await expect(host.getByRole("heading", { name: number })).toBeFocused();
  await expect(onHost.getByLabel("Your answer")).toHaveCount(0);

  await deliverNotices(request);
  await buyer.goto("/dashboard/notifications");
  await buyer
    .getByRole("article")
    .filter({ hasText: "Your complaint has an answer" })
    .getByRole("link", { name: "Open booking" })
    .click();
  await expect(buyer).toHaveURL(/\/tickets#complaints$/);
  await expect(buyer.getByText("The side door was open.")).toBeVisible();
  await ready(buyer);
  await button(buyer, "Pass on to TixWix").click();
  await expect(buyer.getByText("TixWix decides")).toBeVisible();
  await expect(title).toBeFocused();

  const admin = await another(browser, person(event, "admin"));
  await admin.goto("/admin/complaints");
  const onAdmin = admin.getByRole("listitem").filter({ hasText: number });
  await ready(admin);
  await onAdmin.getByRole("button", { name: /^Accept/ }).click();
  await expect(onAdmin).toContainText("Write a note");
  await onAdmin.getByLabel("Note").fill("The main door has to be open.");
  await onAdmin.getByRole("button", { name: /^Accept/ }).click();
  await expect(admin.getByText(`${number} was accepted.`)).toBeFocused();
  await admin.getByRole("link", { name: "Closed" }).click();
  await expect(onAdmin).toContainText("The main door has to be open.");

  await buyer.reload();
  await expect(
    buyer.getByText(/^TixWix accepted this complaint/),
  ).toBeVisible();
  await expect(buyer.getByText("The main door has to be open.")).toBeVisible();

  // It is closed for good, and nobody else gets at it.
  const { id } = (await opened).complaint;
  const decision = { outcome: "rejected", note: "No." };
  const again = await apiAs(request, person(event, "admin"));
  expect(await again.send(`admin/complaints/${id}`, decision)).toMatchObject({
    status: 409,
    body: { error: "This case is already closed." },
  });
  const stranger = await apiAs(request, person(event, "other"));
  for (const [path, data, status] of [
    [`reservations/${booking}/complaints`, { topic: "event", body: "x" }, 404],
    [`complaints/${id}`, { action: "pass_on" }, 404],
    [`host/complaints/${id}`, { body: "x" }, 403],
    [`admin/complaints/${id}`, decision, 403],
  ] as const)
    expect((await stranger.send(path, data)).status, path).toBe(status);
});
