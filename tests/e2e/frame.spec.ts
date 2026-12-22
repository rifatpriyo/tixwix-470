import { expect, test, type Page } from "@playwright/test";

const event = (index: number, title: string) => ({
  id: `11111111-1111-4111-8111-00000000000${index}`,
  slug: `event-${index}`,
  title,
  category: "concert",
  version: 1,
  poster: null,
  venue: { name: "Acoustic Hall", address: "", city: "Dhaka" },
  next_session: "2099-12-20T13:00:00Z",
});
async function mockSearch(page: Page) {
  const asked: string[] = [];
  await page.route("**/api/events?*", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q")!;
    asked.push(q);
    const events = q.startsWith("zz")
      ? []
      : [event(1, "Monsoon Static"), event(2, "Monsoon Mornings")];
    await route.fulfill({
      json: { events, total: events.length, page: 1, pageSize: 12 },
    });
  });
  return asked;
}
const field = (page: Page) =>
  page.getByRole("combobox", { name: "Search events by title" });

test("House lights is rendered by the server and survives a reload", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  if (isMobile)
    await page.getByRole("button", { name: "Menu", exact: true }).click();
  const lights = page.getByRole("switch", { name: "House lights" });
  await expect(lights).not.toBeChecked();
  await lights.click();
  await expect(lights).toBeChecked();
  await expect(html).toHaveAttribute("data-theme", "light");
  // The attribute has to be in the HTML itself. Setting it from a script would
  // show the wrong theme for a moment.
  const reload = await page.reload();
  expect(await reload!.text()).toMatch(/<html[^>]*data-theme="light"/);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#f8faf9",
  );
});
test("search opens from the keyboard and works without a mouse (mocked API)", async ({
  page,
}) => {
  const asked = await mockSearch(page);
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Search", exact: true });
  await trigger.focus();
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(field(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("/");
  await field(page).pressSequentially("mons", { delay: 20 });
  await expect(page.getByRole("option")).toHaveCount(2);
  expect(asked).toEqual(["mons"]);
  // Typing the shortcut inside the field is just typing.
  await page.keyboard.press("/");
  await expect(field(page)).toHaveValue("mons/");
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("option", { name: /Monsoon Mornings/ }),
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/events\/event-2$/);
});
test("Enter searches Explore, and an empty result says so (mocked API)", async ({
  page,
}) => {
  await mockSearch(page);
  await page.goto("/login");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await field(page).fill("zz top");
  await expect(
    page.getByText("No published events match “zz top”."),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/events\?q=zz\+top$/);
  await expect(page.getByLabel("Search by title")).toHaveValue("zz top");
});
test("search never opens on top of another dialog", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "The menu sheet exists only on small screens.");
  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("the design lab is not part of a production build", async ({
  request,
}) => {
  for (const path of ["/lab", "/lab/home", "/lab/poster/1ab00001"])
    expect((await request.get(path)).status()).toBe(404);
});
test("public pages fit a 360px screen and skip the Bangla font without Bangla", async ({
  page,
}) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("anek-bangla")) fonts.push(request.url());
  });
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/login", "/register", "/events?q=zz-none", "/nowhere"]) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      path,
    ).toBe(true);
  }
  expect(fonts.some((url) => url.includes("latin"))).toBe(true);
  expect(fonts.filter((url) => url.includes("bengali"))).toEqual([]);
});
