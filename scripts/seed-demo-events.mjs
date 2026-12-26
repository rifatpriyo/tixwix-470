// Fills the catalogue of the Supabase project in .env.local with demo events.
//   npm run demo:events              show the plan and prepare posters; writes nothing online
//   npm run demo:events -- --write   add whatever is missing
//   npm run demo:events -- --remove  delete the demo events nobody has booked, then their hosts
//
// It only touches accounts and events it made itself. Events go through the same
// steps as a real host's: application, approval, draft, seats, review, publication.
// That needs an administrator, so one is created for the run and deleted after it.
//
// --write and --remove need the project's secret key (Supabase dashboard, Project
// Settings, API keys). Put SUPABASE_SECRET_KEY=... in .env.seed.local, which Git and
// Next.js both ignore, and delete that file when you are done.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import sharp from "sharp";
import { posterArt } from "../src/app/lab/poster-art.ts";
import { demoEvents, hosts } from "./demo-events.mjs";

const mode = process.argv[2] ?? "--plan";
if (!["--plan", "--write", "--remove"].includes(mode))
  throw new Error(`Unknown option ${mode}. Use --write or --remove.`);
for (const file of [".env.local", ".env.seed.local"])
  if (existsSync(file)) process.loadEnvFile(file);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !publicKey)
  throw new Error("Fill .env.local first. See docs/setup.md.");

const bucket = "event-posters";
const posterFolder = ".qa/demo-posters";
const accountsFile = ".qa/demo-hosts.json";
const types = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
const events = demoEvents(Date.now());
mkdirSync(posterFolder, { recursive: true });

function unwrap(step, { data, error }) {
  if (error)
    throw new Error(
      `${step}: ${error.code ?? error.status ?? ""} ${error.message}`,
    );
  return data;
}
const connect = (key) =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** A file you put here yourself wins: name it after the event's key. */
const posterFile = (key) => {
  const name = readdirSync(posterFolder).find(
    (file) =>
      file.slice(0, file.lastIndexOf(".")) === key &&
      types[file.split(".").at(-1)],
  );
  return name && `${posterFolder}/${name}`;
};
async function preparePosters() {
  const missing = events.filter(({ key }) => !posterFile(key));
  for (const { key, category, poster } of missing)
    if (poster.art !== undefined)
      await sharp(Buffer.from(posterArt(category, poster.art)))
        .webp({ quality: 88 })
        .toFile(`${posterFolder}/${key}.webp`);
  const films = missing.filter(({ poster }) => poster.wikipedia);
  if (!films.length) return;
  // Wikipedia refuses quick runs of requests, so take turns and wait when told.
  const get = async (address) => {
    for (let tries = 0; ; tries++) {
      const reply = await fetch(address, {
        headers: { "User-Agent": "film-poster-script/1.0" },
      });
      if (reply.ok) return reply;
      if (reply.status !== 429 || tries === 4)
        throw new Error(`Wikipedia answered ${reply.status}.`);
      const wait = Number(reply.headers.get("retry-after")) || 5;
      await new Promise((done) => setTimeout(done, Math.min(wait, 30) * 1000));
    }
  };
  const answer = await get(
    `https://en.wikipedia.org/w/api.php?${new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "imageinfo",
      iiprop: "url",
      titles: films.map(({ poster }) => `File:${poster.wikipedia}`).join("|"),
    })}`,
  );
  const { query } = await answer.json();
  for (const { key, title, poster } of films) {
    const page = query.pages.find(
      (item) => item.title === `File:${poster.wikipedia}`,
    );
    const source = page?.imageinfo?.[0]?.url;
    if (!source) {
      console.warn(`No poster found for ${title}. It will go up without one.`);
      continue;
    }
    const image = await get(source);
    await sharp(Buffer.from(await image.arrayBuffer()))
      .webp({ quality: 92 })
      .toFile(`${posterFolder}/${key}.webp`);
  }
}

const hostEmail = (host) => `tixwix-demo-${host}@example.com`;
const adminEmail = /^tixwix-demo-admin-[0-9a-f-]{36}@example\.com$/;
async function findUsers(service, matches) {
  const found = [];
  for (let page = 1; ; page++) {
    const { users } = unwrap(
      "List accounts",
      await service.auth.admin.listUsers({ page, perPage: 1000 }),
    );
    found.push(...users.filter(({ email }) => email && matches(email)));
    if (users.length < 1000) return found;
  }
}
const findUser = async (service, email) =>
  (await findUsers(service, (item) => item === email))[0];
/** A run that was killed could not delete its own administrator. */
async function deleteOldAdministrators(service) {
  for (const { id, email } of await findUsers(service, (item) =>
    adminEmail.test(item),
  )) {
    unwrap(`Delete ${email}`, await service.auth.admin.deleteUser(id));
    console.log("Deleted an administrator left by an interrupted run.");
  }
}
async function signIn(email, password) {
  const client = connect(publicKey);
  unwrap(
    `Sign in as ${email}`,
    await client.auth.signInWithPassword({ email, password }),
  );
  return client;
}
/** Runs work with an administrator that exists only until it finishes. */
async function withAdministrator(service, work) {
  const email = `tixwix-demo-admin-${randomUUID()}@example.com`;
  const password = `${randomUUID()}-aA9!`;
  const { user } = unwrap(
    "Create the temporary administrator",
    await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Temporary demo administrator" },
    }),
  );
  try {
    unwrap(
      "Give it the administrator role",
      await service
        .from("user_roles")
        .insert({ user_id: user.id, role: "admin" }),
    );
    return await work(await signIn(email, password));
  } finally {
    const { error } = await service.auth.admin.deleteUser(user.id);
    if (error)
      console.error(
        `REMOVE THIS ADMINISTRATOR BY HAND: ${email} (${user.id}). ${error.message}`,
      );
    else console.log("Temporary administrator deleted.");
  }
}

async function approvedHost(service, admin, name) {
  const { organizer, about } = hosts[name];
  const email = hostEmail(name);
  const saved = existsSync(accountsFile)
    ? JSON.parse(readFileSync(accountsFile, "utf8"))
    : {};
  const password = saved[email] ?? `${randomUUID()}-aA9!`;
  let user = await findUser(service, email);
  if (!user)
    ({ user } = unwrap(
      `Create ${email}`,
      await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: organizer },
      }),
    ));
  else if (!saved[email])
    unwrap(
      `Set a password for ${email}`,
      await service.auth.admin.updateUserById(user.id, { password }),
    );
  // Written at once, so that a later failure does not lose the password.
  writeFileSync(
    accountsFile,
    JSON.stringify({ ...saved, [email]: password }, null, 2),
  );
  const client = await signIn(email, password);
  let [application] = unwrap(
    "Read the host application",
    await client
      .from("host_applications")
      .select("id,status")
      .order("created_at", { ascending: false })
      .limit(1),
  );
  if (!application || application.status === "rejected")
    application = unwrap(
      "Apply as a host",
      await client.rpc("submit_host_application", {
        p_organizer_name: organizer,
        p_contact_email: email,
        p_contact_phone: "+8801700000000",
        p_description: about,
      }),
    );
  if (application.status === "pending")
    unwrap(
      "Approve the host",
      await admin.rpc("review_host_application", {
        p_application_id: application.id,
        p_decision: "approved",
        p_feedback: null,
      }),
    );
  return { id: user.id, client };
}

const ownEvents = async (host) =>
  unwrap(
    "Read the demo events",
    await host.client
      .from("events")
      .select("id,title,status")
      .eq("host_id", host.id),
  );
async function deleteEvent(service, hostId, id) {
  const files = unwrap(
    "List posters",
    await service.storage.from(bucket).list(`${hostId}/${id}`),
  );
  unwrap(
    "Delete seats",
    await service.from("event_seats").delete().eq("event_id", id),
  );
  unwrap(
    "Delete the event",
    await service.from("events").delete().eq("id", id),
  );
  if (files.length)
    unwrap(
      "Delete posters",
      await service.storage
        .from(bucket)
        .remove(files.map(({ name }) => `${hostId}/${id}/${name}`)),
    );
}

async function publish(service, admin, host, event) {
  const { client } = host;
  const [ticket, ...moreTickets] = event.tickets;
  const [first, ...moreSessions] = event.sessions;
  const fields = {
    title: event.title,
    description: event.description,
    category: event.category,
    venue_name: event.venue[0],
    address: event.venue[1],
    city: event.venue[2],
    hall: event.venue[3] ?? "",
    ...first,
    ticket_name: ticket[0],
    price_minor: ticket[1] * 100,
    capacity: ticket[2],
    poster: null,
  };
  const save = async (id, version, poster) =>
    unwrap(
      "Save the draft",
      await client.rpc("save_event", {
        p_id: id,
        p_version: version,
        p_data: { ...fields, poster },
      }),
    );
  let { id, version } = await save(null, null, null);
  const file = posterFile(event.key);
  if (file) {
    // A poster's path holds its event's id, so the draft has to come first.
    const extension = file.split(".").at(-1);
    const path = `${host.id}/${id}/${randomUUID()}.${extension}`;
    unwrap(
      "Upload the poster",
      await client.storage.from(bucket).upload(path, readFileSync(file), {
        contentType: types[extension],
        cacheControl: "0",
      }),
    );
    ({ version } = await save(id, version, path));
  }
  if (event.seats) {
    const { id: category } = unwrap(
      "Read the ticket category",
      await client
        .from("event_ticket_categories")
        .select("id")
        .eq("event_id", id)
        .single(),
    );
    unwrap(
      "Lay out the seats",
      await client.rpc("assign_seating", {
        p_event: id,
        p_version: version++,
        p_category: category,
        p_rows: event.seats[0],
        p_columns: event.seats[1],
      }),
    );
  }
  // The host editor holds one session and one ticket type, so the rest are
  // added directly while the event is still a private draft.
  if (moreSessions.length)
    unwrap(
      "Add sessions",
      await service
        .from("event_sessions")
        .insert(moreSessions.map((session) => ({ event_id: id, ...session }))),
    );
  if (moreTickets.length)
    unwrap(
      "Add ticket types",
      await service.from("event_ticket_categories").insert(
        moreTickets.map(([name, taka, capacity]) => ({
          event_id: id,
          name,
          price_minor: taka * 100,
          capacity,
        })),
      ),
    );
  for (const [who, action] of [
    [client, "submit"],
    [admin, "publish"],
  ])
    ({ version } = unwrap(
      `${action} the event`,
      await who.rpc("transition_event", {
        p_id: id,
        p_version: version,
        p_action: action,
        p_feedback: null,
      }),
    ));
}

async function write(service) {
  await deleteOldAdministrators(service);
  await withAdministrator(service, async (admin) => {
    for (const name of Object.keys(hosts)) {
      const host = await approvedHost(service, admin, name);
      const existing = await ownEvents(host);
      const wanted = events.filter((event) => event.host === name);
      const queue = wanted.filter(
        ({ title }) =>
          !existing.some((e) => e.title === title && e.status === "published"),
      );
      // What an interrupted run left behind was never public or bookable.
      for (const { id, title, status } of existing)
        if (status !== "published" && queue.some((e) => e.title === title))
          await deleteEvent(service, host.id, id);
      const skipped = wanted.length - queue.length;
      const work = async () => {
        for (let event = queue.shift(); event; event = queue.shift()) {
          await publish(service, admin, host, event).catch((error) => {
            throw new Error(`${event.title}: ${error.message}`);
          });
          console.log(`Published ${event.title}`);
        }
      };
      await Promise.all([work(), work(), work()]);
      if (skipped) console.log(`${skipped} already published for ${name}.`);
    }
  });
}

async function remove(service) {
  await deleteOldAdministrators(service);
  for (const name of Object.keys(hosts)) {
    const user = await findUser(service, hostEmail(name));
    if (!user) continue;
    let kept = 0;
    const list = unwrap(
      "Read the demo events",
      await service.from("events").select("id,title").eq("host_id", user.id),
    );
    for (const { id, title } of list) {
      const bookings = unwrap(
        "Look for bookings",
        await service.from("bookings").select("id").eq("event_id", id).limit(1),
      );
      if (bookings.length) {
        kept++;
        console.log(`Kept ${title}: someone has booked it.`);
        continue;
      }
      await deleteEvent(service, user.id, id);
      console.log(`Deleted ${title}`);
    }
    if (!kept)
      unwrap(
        `Delete ${hostEmail(name)}`,
        await service.auth.admin.deleteUser(user.id),
      );
  }
}

if (mode === "--remove") await remove(connect(secret()));
else {
  await preparePosters();
  if (mode === "--write") await write(connect(secret()));
  else {
    console.table(
      events.map((event) => ({
        title: event.title,
        category: event.category,
        city: event.venue[2],
        first: event.sessions[0].starts_at,
        sessions: event.sessions.length,
        taka: event.tickets.map((ticket) => ticket[1]).join(" / "),
        seats: event.seats?.join("×") ?? "",
        poster: posterFile(event.key) ?? "none",
      })),
    );
    console.log(
      `${events.length} events ready. Nothing was sent to Supabase. Add --write to publish them.`,
    );
  }
}
function secret() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || key === publicKey || key.startsWith("sb_publishable_"))
    throw new Error(
      "Put the project's secret key in .env.seed.local as SUPABASE_SECRET_KEY=...",
    );
  return key;
}
