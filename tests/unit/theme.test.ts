import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTheme, themeColor } from "@/lib/theme";

const css = readFileSync("src/app/globals.css", "utf8");
function tokens(selector: string) {
  const start = css.indexOf(`\n${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
}
const themes = {
  dark: tokens(":root"),
  light: tokens('[data-theme="light"]'),
};
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
const grounds = ["background", "surface", "raised", "field", "muted", "hover"];
const text = [
  "foreground",
  "muted-foreground",
  "action",
  "urgent",
  "danger",
  "category-concert",
  "category-movie",
  "category-comedy",
  "category-sports",
  "category-other",
];
const pairs = [
  ["on-action", "action"],
  ["on-action", "action-hover"],
  ["on-urgent", "urgent"],
  ["on-danger", "danger"],
  ["on-danger-soft", "danger-soft"],
  ["on-warning-soft", "warning-soft"],
  ["on-success-soft", "success-soft"],
];

describe.each(Object.entries(themes))("%s theme", (name, theme) => {
  it("keeps text readable on every ground (WCAG 4.5:1)", () => {
    for (const [ink, ground] of [
      ...text.flatMap((t) => grounds.map((g) => [t, g])),
      ...pairs,
    ])
      expect(
        contrast(theme[ink], theme[ground]),
        `${ink} on ${ground}`,
      ).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps control borders and focus rings visible (WCAG 3:1)", () => {
    for (const ground of grounds)
      expect(
        contrast(theme["border-strong"], theme[ground]),
        `border-strong on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
  });
  it("matches the browser toolbar colour", () => {
    expect(themeColor[name as "dark" | "light"]).toBe(theme.background);
  });
});
it("defines the same tokens in both themes and defaults to lights down", () => {
  expect(Object.keys(themes.light).sort()).toEqual(
    Object.keys(themes.dark).sort(),
  );
  expect(parseTheme("light")).toBe("light");
  for (const value of [undefined, "", "dark", "purple"])
    expect(parseTheme(value)).toBe("dark");
});
