import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
// Isolated rendering check: uses the real preview component, without mocking WebGL.
// This does not replace the opt-in Supabase two-customer acceptance suite.
const result = await build({
  stdin: {
    contents: `
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import Preview from './src/components/seat-preview';
const seats=Array.from({length:24},(_,i)=>({id:String(i),category_id:'numbered',section:'Main',row_label:String.fromCharCode(65+Math.floor(i/6)),row_index:Math.floor(i/6),seat_number:i%6+1,columns:6,label:String.fromCharCode(65+Math.floor(i/6))+(i%6+1),available:true}));
function App(){const [index,setIndex]=useState(0);const [list,setList]=useState(seats);const [open,setOpen]=useState(true);window.left??=[];const ready=hall=>{window.hall=hall;const dispose=hall.dispose.bind(hall);hall.dispose=()=>{const left=dispose();window.left.push(left);return left;};};return <main style={{maxWidth:900,margin:'auto',fontFamily:'sans-serif'}}><h1>Demo hall preview check</h1><button onClick={()=>setIndex(0)}>Front row</button><button onClick={()=>setIndex(18)}>Rear row</button><button onClick={()=>setList(seats.map(s=>({...s})))}>Refresh availability</button><button onClick={()=>setList(seats.map(s=>({...s,available:Number(s.id)%2===1})))}>Sell half</button><button onClick={()=>setOpen(!open)}>Open or close</button>{open&&<Preview seat={list[index]} seats={list} onReady={ready}/>}</main>;}
createRoot(document.getElementById('root')).render(<App/>);
`,
    resolveDir: process.cwd(),
    loader: "tsx",
    sourcefile: "preview-check.tsx",
  },
  bundle: true,
  format: "iife",
  jsx: "automatic",
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const server = createServer((req, res) => {
  res.setHeader(
    "Content-Type",
    req.url === "/bundle.js" ? "text/javascript" : "text/html",
  );
  res.end(
    req.url === "/bundle.js"
      ? result.outputFiles[0].text
      : '<!doctype html><html><head><meta charset="utf-8"><title>Preview check</title></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const canvases = new Set();
    const contexts = new Set();
    window.webglContexts = () => canvases.size;
    window.liveContexts = () =>
      [...contexts].filter((context) => !context.isContextLost()).length;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const context = original.call(this, type, ...args);
      if (type.includes("webgl") && context) {
        canvases.add(this);
        contexts.add(context);
      }
      return context;
    };
  });
  await page.goto(url);
  await page.getByLabel("Approximate stage view from A1").waitFor();
  const settle = () => page.waitForFunction(() => !window.hall.stats().busy);
  await settle();
  mkdirSync(".qa", { recursive: true });
  const front = await page
    .locator("canvas")
    .screenshot({ path: ".qa/preview-front.png" });
  await page.getByRole("button", { name: "Rear row" }).click();
  await page.getByLabel("Approximate stage view from D1").waitFor();
  await page.waitForTimeout(100);
  await settle();
  const rear = await page
    .locator("canvas")
    .screenshot({ path: ".qa/preview-rear.png" });
  assert.ok(
    !front.equals(rear),
    "Front and rear cameras must render differently.",
  );
  console.log(
    "PASS actual WebGL rendering and distinct front/rear audience viewpoints",
  );
  const before = await page.evaluate(() => window.webglContexts());
  for (let refresh = 0; refresh < 5; refresh++)
    await page.getByRole("button", { name: "Refresh availability" }).click();
  await page.getByLabel("Approximate stage view from D1").waitFor();
  assert.equal(before, 1, "Changing seats must reuse the WebGL context.");
  assert.equal(
    await page.evaluate(() => window.webglContexts()),
    before,
    "Refreshed availability must not rebuild the scene.",
  );
  console.log("PASS five availability refreshes reuse one WebGL context");
  const same = await page.evaluateHandle(() => window.hall);
  await page.waitForFunction((hall) => !hall.stats().busy, same);
  const free = await page.locator("canvas").screenshot();
  await page.getByRole("button", { name: "Sell half" }).click();
  await page.waitForTimeout(100);
  await page.waitForFunction((hall) => !hall.stats().busy, same);
  assert.ok(
    !free.equals(await page.locator("canvas").screenshot()),
    "Sold seats must look different.",
  );
  assert.ok(
    await page.evaluate((hall) => hall === window.hall, same),
    "Sold seats must change inside the open hall.",
  );
  console.log("PASS sold seats change in place");
  const toggle = page.getByRole("button", { name: "Open or close" });
  await toggle.click();
  for (let mount = 0; mount < 10; mount++) {
    await toggle.click();
    await page.getByLabel("Approximate stage view from D1").waitFor();
    assert.equal(await page.evaluate(() => window.liveContexts()), 1);
    await toggle.click();
    await page.locator("canvas").waitFor({ state: "detached" });
  }
  assert.equal(
    await page.evaluate(() => window.liveContexts()),
    0,
    "A closed hall must give its WebGL context back.",
  );
  const left = await page.evaluate(() => window.left);
  assert.equal(left.length, 11);
  assert.ok(
    left.every(({ geometries, textures }) => !geometries && !textures),
    `Closed halls must free what they made: ${JSON.stringify(left)}`,
  );
  console.log(
    "PASS ten more mounts and unmounts leave no context, geometry or texture",
  );
  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl") ? null : original.call(this, type, ...args);
    };
  });
  await fallback.goto(url);
  await fallback
    .getByText("3D is unavailable on this device.", { exact: false })
    .waitFor();
  await fallback.getByRole("button", { name: "Rear row" }).click();
  await fallback
    .getByText("Approximate audience view from Main D1.", { exact: false })
    .waitFor();
  console.log(
    "PASS unsupported-WebGL explanation and usable selection controls",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
