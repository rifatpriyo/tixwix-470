// The whole site on this computer, with accounts and events to try it with.
//   npm run demo:local
//
// It needs no Supabase project, no keys and no internet. The database is the
// project's own migrations in an embedded PostgreSQL, and
// tests/support/stand-in.mjs answers in place of Supabase. It lives in memory:
// Ctrl+C ends it, and nothing is kept or sent anywhere. It shows how the site
// works. It does not show that hosted Supabase works.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { standInEnv } from "../tests/support/stand-in-env.mjs";

// demo-world.mjs reads TypeScript files, which older versions of Node cannot.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(
    `This needs Node 22.23.4 (see .nvmrc) or Node 24. You have ${process.versions.node}.`,
  );
  process.exit(1);
}
const { accounts, fillWorld, password } = await import("./demo-world.mjs");

const site = "http://127.0.0.1:3000";
const standIn = "http://127.0.0.1:54391";
const running = [];
function stop(code = 0) {
  for (const program of running) program.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

for (const address of [site, standIn])
  await new Promise((free, taken) => {
    const { hostname, port } = new URL(address);
    const probe = createServer()
      .once("error", taken)
      .listen(Number(port), hostname, () => probe.close(free));
  }).catch(() => {
    console.error(
      `Something already uses ${address}. Stop it first, for example a development server.`,
    );
    stop(1);
  });

function start(name, args, env = {}) {
  const program = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit"],
  });
  program.once("exit", (code) => {
    console.error(`${name} stopped (${code}).`);
    stop(1);
  });
  running.push(program);
}
async function answers(url) {
  for (let tries = 0; tries < 240; tries++) {
    if (
      await fetch(url).then(
        (reply) => reply.ok,
        () => false,
      )
    )
      return;
    await new Promise((next) => setTimeout(next, 500));
  }
  throw new Error(`${url} did not answer.`);
}

console.log("Starting the database and the site…");
start("The stand-in", ["tests/support/stand-in.mjs", new URL(standIn).port]);
start(
  "The site",
  ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1"],
  standInEnv(site, standIn),
);
await answers(`${standIn}/stand-in/calls`);
await answers(`${site}/login`);
console.log("Adding people, events and bookings…");
const { events, bookings, offers, people, work } = await fillWorld(
  standIn,
  site,
);
// What `npm run worker:post-purchase` does for a real project.
setInterval(() => work().catch(console.error), 5000);

// The first visit to a page also compiles it, so visit them all now.
console.log("Getting the pages ready…");
const theatre = events["the-last-ferry"];
for (const [who, paths] of [
  [
    "guest",
    [
      "/",
      "/events",
      `/events/${theatre.slug}`,
      `/events/${events.over.slug}`,
      `/transfers/${offers.waiting.id}`,
      `/tickets/${offers.accepted.ticket_id}`,
      `/events/${events.private.slug}`,
    ],
  ],
  [
    "customer",
    [
      "/dashboard",
      "/dashboard/tickets",
      "/dashboard/reviews",
      "/dashboard/waitlist",
      "/dashboard/notifications",
      "/dashboard/host-application",
      `/checkout/${bookings.hold.id}`,
      `/checkout/${bookings.theatre.id}/tickets`,
    ],
  ],
  [
    "host",
    [
      "/host",
      `/host/events/${theatre.id}`,
      `/host/events/${theatre.id}/operations`,
      `/manage/events/${theatre.id}/promos`,
      "/host/reports",
      "/host/earnings",
      `/host/events/${events.private.id}/guests`,
      `/host/reports?event=${theatre.id}`,
      "/check-in",
    ],
  ],
  [
    "admin",
    [
      "/admin/events",
      `/admin/events/${events.pending.id}`,
      "/admin/host-applications",
      "/admin/payments",
      "/admin/post-purchase",
      "/admin/reviews",
      "/admin/settlements",
    ],
  ],
])
  for (const path of paths) await people[who].visit(path);

const line = (who, what) => `  ${accounts[who].padEnd(22)} ${what}`;
console.log(`
TixWix is ready: ${site}
Design lab:      ${site}/lab

Password for every account: ${password}
${line("customer", "has tickets, a refund, a moved show, a place on a waitlist and an evening to review")}
${line("guest", "was given two tickets by the customer, and is offered another")}
${line("regular", "bought tickets all month, and stayed at home on one evening")}
${line("host", "runs concerts, films and a play; one draft was sent back")}
${line("sports", "runs the sports events")}
${line("admin", "has events, an application and a reported review to look at")}
${line("applicant", "waits for approval as a host")}
${line("visitor", "wrote the review that somebody reported")}

A hall of 400 seats: ${site}/events/${theatre.slug}
Promo code there:    FERRY10
The host's report:   ${site}/host/reports?event=${theatre.id}
An evening with reviews:
  ${site}/events/${events.over.slug}
Two showtimes, an early-bird ticket that ended and a limit:
  ${site}/events/${events.sales.slug}
A private event, for the customer and the guest:
  ${site}/events/${events.private.slug}
A ticket that waits for the guest's answer:
  ${site}/transfers/${offers.waiting.id}

Everything is invented and lives in this computer's memory. Ctrl+C ends it.`);
