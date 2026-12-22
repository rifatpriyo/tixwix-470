import { expect, type Page } from "@playwright/test";

/** Opens a lab screen and waits until React answers its controls. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button, input, select, a")].every(
      (item) =>
        item.closest("nextjs-portal") ||
        Object.keys(item).some((key) => key.startsWith("__react")),
    ),
  );
}
export async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}
