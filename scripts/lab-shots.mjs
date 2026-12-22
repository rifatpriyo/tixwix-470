// Screenshots every design lab screen and checks each one for sideways scroll,
// browser errors and requests that escape the lab.
//   npm run dev            (in another terminal)
//   npm run lab:shots      (all screens)   or   npm run lab:shots -- home event
// LAB_URL changes the address. Images go to .qa/lab, which Git ignores.
// (Playwright empties test-results at the start of every browser test run.)
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.env.LAB_URL ?? "http://127.0.0.1:3000";
const out = ".qa/lab";
const workers = 10;
const sizes = { wide: [1440, 900], phone: [390, 844], narrow: [360, 740] };
const themes = ["dark", "light"];
mkdirSync(out, { recursive: true });

// React's hydration message is long; the changed lines are what matter.
const explain = (text) =>
  (text.match(/^[+-] {2,}.*$/gm)?.join(" ") ?? text)
    .replace(/\s+/g, " ")
    .slice(0, 300);

// Playwright edits inputs for a screenshot, so let React attach first.
const interactive = (page, timeout) =>
  page.waitForFunction(
    () =>
      [...document.querySelectorAll("button, input, select, a")].every(
        (item) =>
          item.closest("nextjs-portal") ||
          Object.keys(item).some((key) => key.startsWith("__react")),
      ),
    null,
    { timeout },
  );

const browser = await chromium.launch();
const problems = [];
try {
  const index = await browser.newPage();
  const response = await index.goto(`${base}/lab`);
  if (!response?.ok())
    throw new Error(
      `${base}/lab answered ${response?.status()}. Use the dev server.`,
    );
  await interactive(index, 20_000).catch(() => {
    throw new Error(
      `${base}/lab loaded but never became interactive. Is ${new URL(base).hostname} in allowedDevOrigins?`,
    );
  });
  const links = await index
    .locator('a[href^="/lab/"]')
    .evaluateAll((items) => items.map((a) => a.getAttribute("href")));
  await index.close();
  const wanted = process.argv.slice(2);
  const paths = ["/lab", ...new Set(links)].filter(
    (path) => !wanted.length || wanted.includes(path.split("/").at(-1)),
  );
  const jobs = paths.flatMap((path) =>
    Object.keys(sizes).flatMap((size) =>
      // Width problems do not depend on colour, so one theme covers "narrow".
      (size === "narrow" ? ["dark"] : themes).map((theme) => ({
        path,
        size,
        theme,
      })),
    ),
  );
  const total = jobs.length;
  async function work() {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { path, size, theme } = job;
      const [width, height] = sizes[size];
      const name = `${path.split("/").at(-1)}-${size}-${theme}`;
      const context = await browser.newContext({
        viewport: { width, height },
        reducedMotion: "reduce",
        hasTouch: size !== "wide",
      });
      await context.addCookies([
        { name: "tixwix-lights", value: theme, url: base },
      ]);
      const page = await context.newPage();
      page.on("console", (message) => {
        if (message.type() === "error")
          problems.push(`${name}: ${explain(message.text())}`);
      });
      page.on("pageerror", (error) => problems.push(`${name}: ${error}`));
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (
          url.pathname.startsWith("/api/") &&
          !url.pathname.startsWith("/api/event-posters/1ab")
        )
          problems.push(`${name}: request escaped to ${url.pathname}`);
      });
      try {
        await page.goto(base + path, { waitUntil: "load" });
        await interactive(page, 30_000);
        await page.addStyleTag({ content: "nextjs-portal{display:none}" });
        await page.evaluate(async () => {
          await document.fonts.ready;
          // Scroll past lazy images. Editing them would race with hydration.
          for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
            scrollTo(0, y);
            await new Promise(requestAnimationFrame);
          }
          scrollTo(0, 0);
          await Promise.allSettled(
            [...document.images].map((image) => image.decode()),
          );
        });
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        if (extra > 0) problems.push(`${name}: scrolls sideways by ${extra}px`);
        if (size !== "narrow")
          await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
      } catch (error) {
        problems.push(`${name}: ${error}`);
      } finally {
        await context.close();
      }
    }
  }
  await Promise.all(Array.from({ length: workers }, work));
  console.log(`${total} views of ${paths.length} screens saved in ${out}`);
} finally {
  await browser.close();
}
for (const problem of problems) console.error(problem);
if (problems.length) process.exitCode = 1;
else console.log("PASS no sideways scroll, browser errors or escaped requests");
