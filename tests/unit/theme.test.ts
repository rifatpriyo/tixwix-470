import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast } from "@/lib/accent";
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
  dark: tokens(':root,\n[data-theme="dark"]'),
  light: tokens('[data-theme="light"]'),
};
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
  ["on-pass", "pass"],
  ["on-hold", "hold"],
  ["on-stop", "stop"],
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
  it("keeps control borders, focus rings and bars visible (WCAG 3:1)", () => {
    for (const ground of grounds)
      for (const mark of ["border-strong", "chart", "chart-below"])
        expect(
          contrast(theme[mark], theme[ground]),
          `${mark} on ${ground}`,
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
