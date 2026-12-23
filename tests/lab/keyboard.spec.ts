import { expect, test } from "@playwright/test";
import { open } from "./open";

/** A window of 1280 by 720 at 200% zoom. The header and the bar at the bottom
    take the most room of it here. */
test.use({ viewport: { width: 640, height: 360 } });

for (const screen of ["event", "editor-draft", "admin-event", "account"])
  test(`the keyboard never reaches something out of sight on ${screen}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "The window has one size here.");
    test.slow();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, `/lab/${screen}`);
    await page.waitForLoadState("networkidle");
    const hidden: string[] = [];
    let stops = 0;
    for (; stops < 150; stops++) {
      await page.keyboard.press("Tab");
      const seen = await page.evaluate(async () => {
        const at = document.activeElement as HTMLElement | null;
        if (!at || at === document.body || at.localName === "nextjs-portal")
          return "end";
        // A date field has a stop for each of its parts.
        if (at.dataset.last !== undefined) return "same";
        if (at.dataset.stop !== undefined) return "end";
        document.querySelector("[data-last]")?.removeAttribute("data-last");
        at.dataset.stop = at.dataset.last = "";
        // What is pressed for a hidden input is its label.
        const target = at.closest("label") ?? at;
        const visible = () => {
          const { left, top, width, height } = target.getBoundingClientRect();
          return [0.1, 0.5, 0.9].some((x) =>
            [0.1, 0.5, 0.9].some((y) =>
              target.contains(
                document.elementFromPoint(left + width * x, top + height * y),
              ),
            ),
          );
        };
        // "Skip to content" lies over the logo while it slides away.
        for (let frame = 0; frame < 30; frame++) {
          if (visible()) return "visible";
          await new Promise(requestAnimationFrame);
        }
        return `${at.localName} ${at.getAttribute("aria-label") ?? at.textContent?.trim().slice(0, 40)}`;
      });
      if (seen === "end") break;
      if (seen !== "visible" && seen !== "same") hidden.push(seen);
    }
    expect(stops).toBeGreaterThan(10);
    expect(hidden).toEqual([]);
  });
