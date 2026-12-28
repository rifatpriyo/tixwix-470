import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import jsqr from "jsqr";
import sharp from "sharp";
import type { TestUser } from "../support/event-users";

export const standIn = "http://127.0.0.1:54390";
export type Seed = { event_id: string; slug: string; users: TestUser[] };
/** An event of its own for each test, with people nobody else signs in as. */
export const seed = async (request: APIRequestContext): Promise<Seed> =>
  (await request.post(`${standIn}/stand-in/seed`)).json();
export const person = ({ users }: Seed, role: string) =>
  users.find((user) => user.role === role)!;
export const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
/** Pays with the account that is chosen. The button names the exact amount. */
export const payNow = (page: Page) =>
  page.getByRole("button", { name: /^Pay BDT\s[\d,]+\.\d\d$/ });
export const seat = (page: Page, name: string, state = "available") =>
  page.getByRole("button", { name: `${name}, ${state}`, exact: true });

export async function signIn(page: Page, { email, password }: TestUser) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await button(page, "Sign in").click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
/** Reads the code in a picture of the page, as a scanner at the door does. */
export async function scan(target: Locator) {
  const { data, info } = await sharp(await target.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsqr(new Uint8ClampedArray(data), info.width, info.height)?.data;
}
/** A browser of their own for one more person. */
export async function another(
  browser: Browser,
  user: TestUser,
  options?: BrowserContextOptions,
) {
  const page = await (await browser.newContext(options)).newPage();
  await signIn(page, user);
  return page;
}
export const fits = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
/** Never let these tests near a real project. */
export async function onlyTheStandIn(request: APIRequestContext) {
  const calls = async (): Promise<string[]> =>
    (await request.get(`${standIn}/stand-in/calls`)).json();
  const before = await calls();
  await request.get("/events");
  expect((await calls()).length).toBeGreaterThan(before.length);
}
/** Until React answers the buttons of the page. One that is pressed before does
    nothing, as for a person who is faster than the script. React marks a button
    while it still prepares the page, so this asks what React asks itself before
    it hands out a click: whether anything around it waits to be put in place. */
export const ready = (page: Page) =>
  page.waitForFunction(() => {
    type Fiber = { alternate: unknown; flags: number; return: Fiber | null };
    const placementOrHydrating = 2 | 4096;
    const buttons = [...document.querySelectorAll("main button")];
    return (
      buttons.length > 0 &&
      buttons.every((item) => {
        const key = Object.keys(item).find((name) =>
          name.startsWith("__reactFiber$"),
        );
        if (!key) return false;
        let fiber = (item as unknown as Record<string, Fiber | null>)[key];
        for (; fiber && !fiber.alternate; fiber = fiber.return)
          if (fiber.flags & placementOrHydrating) return false;
        return true;
      })
    );
  });
