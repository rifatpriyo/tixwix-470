// Photographs the 3D hall and measures it: five rooms, four sizes, four views.
// The largest has 600 seats in four sections, one of them a balcony. The stadium
// has views of its own, and limits for its triangles.
//   npm run dev            (in another terminal)
//   npm run lab:hall       (everything)   or   npm run lab:hall -- cinema
// It asks for the computer's own graphics card and names what it got, because
// frame times from software drawing say nothing about a visitor's screen.
// Contact sheets go to .qa/hall, which Git ignores. LAB_URL changes the address.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = process.env.LAB_URL ?? "http://127.0.0.1:3000";
const out = ".qa/hall";
const rooms = ["concert", "cinema", "comedy", "sports", "auditorium"].filter(
  (room) => process.argv.length < 3 || process.argv.slice(2).includes(room),
);
/** Name, and the camera it asks the hall for. */
const views = [["overview"], ["stage"], ["top"], ["seat", "C2"]];
/** The largest hall also shows its balcony, from above and from its last row. */
const grand = [
  ["overview"],
  ["section", "Balcony"],
  ["top"],
  ["seat", "Balcony E16"],
];
const plain = { small: views, medium: views, large: views, full: grand };
/** First and last rows, a balcony, and two stands that face each other. */
const stadium = {
  small: views,
  theatre: [
    ["overview"],
    ["section", "Stalls"],
    ["seat", "Stalls A1"],
    ["seat", "Balcony F10"],
  ],
  full: grand,
  stands: [
    ["overview"],
    ["section", "East B"],
    ["seat", "West A J8"],
    ["stage"],
  ],
};
const sheet = (room) => (room === "sports" ? stadium : plain);
const mostTriangles = { low: 300_000, medium: 1_000_000, high: 1_000_000 };
const box = { width: 1086, height: 600 };
const gap = 6;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  args: [
    process.platform === "win32" ? "--use-angle=d3d11" : "--use-gl=angle",
    "--ignore-gpu-blocklist",
    "--enable-gpu",
  ],
});
const problems = [];
const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1] ?? 0;
async function visit(room, size, motion) {
  const context = await browser.newContext({
    viewport: { width: 1152, height: 1000 },
    reducedMotion: motion ? "no-preference" : "reduce",
    // High quality draws up to two pixels each way, so measure that.
    deviceScaleFactor: motion ? 2 : 1,
  });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error")
      problems.push(`${room} ${size}: ${message.text().slice(0, 300)}`);
  });
  await page.goto(`${base}/lab/hall-${room}?size=${size}`);
  await page.waitForFunction(() => window.hall, null, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await page.locator("canvas").scrollIntoViewIfNeeded();
  return { context, page };
}
async function photograph(room) {
  const shots = [];
  for (const [size, looks] of Object.entries(sheet(room))) {
    const { context, page } = await visit(room, size, false);
    await page.evaluate(() => window.hall.hold("medium"));
    for (const lights of [true, false])
      for (const view of looks) {
        await page.evaluate(
          ([[kind, name], lights]) => {
            const { hall } = window;
            hall.setHouse(lights);
            hall.show(
              kind === "seat" ? { kind, id: hall.idOf(name) } : { kind, name },
            );
          },
          [view, lights],
        );
        await page.waitForTimeout(110);
        shots.push(await page.locator("canvas").screenshot());
      }
    await context.close();
  }
  const [w, h] = [box.width >> 1, box.height >> 1];
  await sharp({
    create: {
      width: 4 * (w + gap) - gap,
      height: 2 * Object.keys(sheet(room)).length * (h + gap) - gap,
      channels: 3,
      background: "#888",
    },
  })
    .composite(
      await Promise.all(
        shots.map(async (shot, index) => ({
          input: await sharp(shot).resize(w, h, { fit: "cover" }).toBuffer(),
          left: (index % 4) * (w + gap),
          top: Math.floor(index / 4) * (h + gap),
        })),
      ),
    )
    .png()
    .toFile(`${out}/${room}.png`);
}
/** Turns the camera for a while at each level and reads the clock. */
async function measure(room, size) {
  const { context, page } = await visit(room, size, true);
  const result = await page.evaluate(async () => {
    const { hall } = window;
    const frame = () => new Promise(requestAnimationFrame);
    const gl = hall.canvas.getContext("webgl2");
    const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const names = gl.getExtension("WEBGL_debug_renderer_info");
    const levels = {};
    for (const level of ["low", "medium", "high"]) {
      hall.hold(level);
      for (let i = 0; i < 20; i++) await frame();
      const before = hall.stats().times.length;
      const queries = [];
      let calls = 0;
      let triangles = 0;
      for (let i = 0; i < 64; i++) {
        hall.turn(i < 32 ? 9 : -9, 0);
        const query = timer && i % 6 === 0 ? gl.createQuery() : null;
        if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        await frame();
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          queries.push(query);
        }
        const stats = hall.stats();
        calls = Math.max(calls, stats.calls);
        triangles = Math.max(triangles, stats.triangles);
      }
      for (let i = 0; i < 10; i++) await frame();
      levels[level] = {
        calls,
        triangles,
        pixels: gl.drawingBufferWidth * gl.drawingBufferHeight,
        times: hall.stats().times.slice(before).slice(-60),
        gpu: queries.map(
          (query) => gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6,
        ),
      };
    }
    return {
      card: names && gl.getParameter(names.UNMASKED_RENDERER_WEBGL),
      levels,
    };
  });
  await context.close();
  return result;
}
try {
  await Promise.all(rooms.map(photograph));
  console.log(
    `Contact sheets: ${out}. Each size has a row lit and a row dimmed: ${Object.keys(plain).join(", ")}, and for the stadium ${Object.keys(stadium).join(", ")}.`,
  );
  // One at a time, or they would slow each other down.
  const rows = [];
  let card;
  for (const room of rooms)
    for (const size of [room === "sports" ? "stands" : "medium", "full"]) {
      const result = await measure(room, size);
      card = result.card;
      for (const [
        level,
        { calls, triangles, pixels, times, gpu },
      ] of Object.entries(result.levels)) {
        rows.push({
          room,
          size,
          level,
          "draw calls": calls,
          triangles,
          megapixels: +(pixels / 1e6).toFixed(2),
          "frame ms": +middle(times).toFixed(1),
          "slowest 5%": +(
            times.toSorted((a, b) => a - b)[Math.floor(times.length * 0.95)] ??
            0
          ).toFixed(1),
          "GPU ms": +middle(gpu).toFixed(1),
        });
        if (calls >= 60)
          problems.push(`${room} ${size} ${level}: ${calls} draw calls`);
        if (room === "sports" && triangles > mostTriangles[level])
          problems.push(`${room} ${size} ${level}: ${triangles} triangles`);
      }
    }
  console.table(rows);
  console.log(`Drawn by: ${card}`);
} finally {
  await browser.close();
}
for (const problem of new Set(problems)) console.error(`!! ${problem}`);
process.exitCode = problems.length ? 1 : 0;
