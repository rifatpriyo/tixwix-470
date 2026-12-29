// Fills the Supabase project in .env.local with real films, concerts and matches
// (scripts/real-events.mjs), and with bookings from made-up customers.
//   npm run seed:real              show the plan; sends nothing
//   npm run seed:real -- --write   add whatever is missing
//   npm run seed:real -- --remove  delete what this script made
// To swap one event on a site that is already filled, and leave the rest alone:
//   npm run seed:real -- --write harry-potter-sorcerers-stone   the key of one event
//   npm run seed:real -- --remove "King"                        the title of one event
//
// Everything goes through the site's own steps, as each host and customer. Only
// dates are changed with SQL: a sale can not be made in the past, and an evening
// can not be over, in any other way. --remove needs SQL too, because no step of the
// site deletes a booking. SQL runs through the Supabase CLI, signed in as the owner,
// and only touches accounts whose address starts with "tixwix-demo-".
//
// Both need the project's secret key: SUPABASE_SECRET_KEY=... in .env.seed.local,
// which Git and Next.js both ignore. Delete that file when you are done.
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import sharp from "sharp";
import { customers, hosts, realEvents } from "./real-events.mjs";

const mode = process.argv[2] ?? "--plan";
/** One event only: its key for --write, its title on the site for --remove. */
const only = process.argv[3];
if (!["--plan", "--write", "--remove"].includes(mode))
  throw new Error(`Unknown option ${mode}. Use --write or --remove.`);
if (only === "") throw new Error("The name of the event is empty.");
for (const file of [".env.local", ".env.seed.local"])
  if (existsSync(file)) process.loadEnvFile(file);

const day = 86_400_000;
const hour = 3_600_000;
const bucket = "event-posters";
const posterFolder = ".qa/real-posters";
const accountsFile = ".qa/real-accounts.json";
const types = { jpg: "image/jpeg", webp: "image/webp" };
const events = realEvents(Date.now()).filter(
  ({ key }) => mode !== "--write" || !only || key === only,
);
if (!events.length) throw new Error(`No event has the key ${only}.`);

const hostEmail = (name) => `tixwix-demo-host-${name}@example.com`;
const customerEmail = (index) =>
  `tixwix-demo-customer-${String(index + 1).padStart(2, "0")}@example.com`;
const adminEmail = /^tixwix-demo-admin-[0-9a-f-]{36}@example\.com$/;
const ownCustomers = `(select id from auth.users where email in (${customers.map((_, i) => `'${customerEmail(i)}'`)}))`;
const ownHosts = `(select id from auth.users where email in (${Object.keys(hosts).map((name) => `'${hostEmail(name)}'`)}))`;

// The same words always give the same number and the same id, so that a second run
// asks for the same bookings and finds them.
const digest = (words) => createHash("sha256").update(words).digest();
const chance = (words) => digest(words).readUInt32BE(0) / 2 ** 32;
const idFrom = (words) =>
  digest(words)
    .toString("hex")
    .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-8$4-$5");

// The plan ------------------------------------------------------------------
const seatsOf = (event, price) =>
  event.seating.sections
    .filter((section) => section.price === price)
    .reduce(
      (sum, { rows, columns, blocked }) =>
        sum + rows * columns - blocked.length,
      0,
    );
/** Groups of 1 to 6, most often two people. */
const groupSize = (words) => {
  const sizes = [1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 6, 6];
  return sizes[Math.floor(chance(words) * sizes.length)];
};
function plannedBookings(event) {
  const list = [];
  event.sales.forEach((ratio, session) => {
    const people = customers
      .map((_, index) => index)
      .sort(
        (a, b) =>
          chance(`${event.key}/${session}/${a}`) -
          chance(`${event.key}/${session}/${b}`),
      );
    let turn = 0;
    event.tickets.forEach(([, , capacity], category) => {
      const places = event.seating ? seatsOf(event, category) : capacity;
      for (let left = Math.round(places * ratio); left > 0;) {
        const key = `${event.key}/${session}/${turn}`;
        const count = Math.min(left, groupSize(key), event.limit ?? 6);
        list.push({
          key,
          session,
          category,
          count,
          customer: people[turn % people.length],
          promo: Boolean(event.promo) && chance(`${key}/promo`) < 0.4,
        });
        left -= count;
        turn++;
      }
    });
  });
  return list;
}
const plans = new Map(events.map((e) => [e.key, plannedBookings(e)]));
/** Some people give a ticket back and some pass one on, but never for an evening
    that is over or sold out. */
const calm = events
  .filter(({ past, waitlist }) => !past && !waitlist)
  .flatMap(({ key }) => plans.get(key).filter(({ count }) => count > 1))
  .sort((a, b) => chance(`${a.key}/after`) - chance(`${b.key}/after`));
const refunded = new Set(calm.slice(0, 10).map(({ key }) => key));
const passedOn = new Set(calm.slice(10, 20).map(({ key }) => key));

function showPlan() {
  console.table(
    events.map((event) => {
      const plan = plans.get(event.key);
      return {
        event: event.title.slice(0, 44),
        category: event.category,
        first: (event.past ?? event.sessions[0]).starts_at.slice(0, 10),
        showtimes: event.sessions.length,
        bookings: plan.length,
        tickets: plan.reduce((sum, { count }) => sum + count, 0),
        poster: posterFile(event.key) ? "ready" : "to download",
      };
    }),
  );
  const all = [...plans.values()].flat();
  console.log(
    `${events.length} events, ${Object.keys(hosts).length} hosts, ${customers.length} customers, ${all.length} bookings of ${all.reduce((sum, { count }) => sum + count, 0)} tickets.`,
  );
}

// Posters -------------------------------------------------------------------
function posterFile(key) {
  const name = ["jpg", "webp"]
    .map((type) => `${posterFolder}/${key}.${type}`)
    .find(existsSync);
  return name;
}
/** Downloads what is missing. An image over 5 MB is saved again, never enlarged. */
async function preparePosters() {
  mkdirSync(posterFolder, { recursive: true });
  for (const { key, poster } of events) {
    if (posterFile(key)) continue;
    const reply = await fetch(poster.image, {
      headers: { "User-Agent": "Mozilla/5.0 (poster download)" },
    });
    if (!reply.ok) throw new Error(`Poster of ${key}: ${reply.status}`);
    let bytes = Buffer.from(await reply.arrayBuffer());
    const { width, height, format } = await sharp(bytes).metadata();
    if (width < 1000 || height <= width)
      throw new Error(`Poster of ${key} is ${width} x ${height}.`);
    if (bytes.length > 5_000_000 || !["jpeg", "webp"].includes(format))
      bytes = await sharp(bytes).jpeg({ quality: 88 }).toBuffer();
    const type = bytes.subarray(0, 4).toString() === "RIFF" ? "webp" : "jpg";
    writeFileSync(`${posterFolder}/${key}.${type}`, bytes);
  }
}

// Talking to the project ----------------------------------------------------
function unwrap(step, { data, error }) {
  if (error)
    throw new Error(
      `${step}: ${error.code ?? error.status ?? ""} ${error.message}`,
    );
  return data;
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const connect = (key) =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function inTurns(items, workers, work) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (queue.length) await work(queue.shift());
    }),
  );
}

/** Runs SQL and returns the rows of its last statement. The stand-in for tests
    (tests/support/stand-in.mjs) takes it over HTTP, and Supabase through its CLI. */
async function sql(text, { readOnly = false } = {}) {
  const { hostname } = new URL(url);
  if (hostname === "127.0.0.1") {
    const reply = await fetch(`${url}/stand-in/sql`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql: text }),
    });
    const answer = await reply.json();
    if (!reply.ok) throw new Error(`SQL: ${answer.message}`);
    return answer;
  }
  const project = hostname.match(/^([a-z]{20})\.supabase\.co$/)?.[1];
  if (!project) throw new Error("This address is not a Supabase project.");
  const file = `.qa/seed-${randomUUID()}.sql`;
  writeFileSync(file, text);
  try {
    // One string, because npx is a script on Windows. No part of it is typed in.
    const { status, stdout, stderr } = spawnSync(
      `npx --yes supabase@3 db query --remote=${project} --file ${file} --output-format json ${readOnly ? "--read-only" : "--yes"}`,
      { shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    if (status !== 0)
      throw new Error(`SQL: ${(stderr || stdout).slice(-1500)}`);
    const answer = JSON.parse(stdout.slice(stdout.search(/[[{]/)));
    return answer.rows ?? answer.data?.rows ?? answer;
  } finally {
    rmSync(file);
  }
}
/** Values for jsonb_to_recordset. Only ids and times made here go in. */
const rowsOf = (rows, columns) =>
  `jsonb_to_recordset($rows$${JSON.stringify(rows)}$rows$::jsonb) as r(${columns})`;

// Accounts ------------------------------------------------------------------
async function allUsers(service) {
  const found = [];
  for (let page = 1; ; page++) {
    const { users } = unwrap(
      "List accounts",
      await service.auth.admin.listUsers({ page, perPage: 1000 }),
    );
    found.push(...users.filter(({ email }) => email));
    if (users.length < 1000) return found;
  }
}
const deleteUser = async (service, { id, email }) =>
  unwrap(`Delete ${email}`, await service.auth.admin.deleteUser(id));
/** A run that was killed could not delete its own administrator. */
async function deleteOldAdministrators(service, users) {
  for (const user of users.filter(({ email }) => adminEmail.test(email))) {
    await deleteUser(service, user);
    console.log("Deleted an administrator left by an interrupted run.");
  }
}
async function signIn(email, password) {
  const client = connect(publicKey);
  for (let tries = 0; ; tries++) {
    const answer = await client.auth.signInWithPassword({ email, password });
    // Supabase takes about 30 sign-ins in 5 minutes from one address.
    if (answer.error?.status !== 429 || tries === 20) {
      unwrap(`Sign in as ${email}`, answer);
      return client;
    }
    if (!tries) console.log("Too many sign-ins for now, so waiting a little.");
    await wait(20_000);
  }
}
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
/** An account that is confirmed from the start, so that no email is sent. */
async function account(service, users, email, name) {
  const saved = existsSync(accountsFile)
    ? JSON.parse(readFileSync(accountsFile, "utf8"))
    : {};
  const password = saved[email] ?? `${randomUUID()}-aA9!`;
  let user = users.find((one) => one.email === email);
  if (!user)
    ({ user } = unwrap(
      `Create ${email}`,
      await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: name },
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
  let client;
  /** Signs in when there is something to do, and only once. */
  const db = () => (client ??= signIn(email, password));
  return { id: user.id, email, db };
}
async function approve(host, admin, { organizer, about }) {
  const client = await host.db();
  let [application] = unwrap(
    "Read the host application",
    await client
      .from("host_applications")
      .select("id,status")
      .order("created_at", { ascending: false })
      .limit(1),
  );
  application ??= unwrap(
    "Apply as a host",
    await client.rpc("submit_host_application", {
      p_organizer_name: organizer,
      p_contact_email: host.email,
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
}

// Events --------------------------------------------------------------------
async function deletePosters(service, hostId, id) {
  const folder = `${hostId}/${id}`;
  const files = unwrap(
    "List posters",
    await service.storage.from(bucket).list(folder),
  );
  if (files.length)
    unwrap(
      "Delete posters",
      await service.storage
        .from(bucket)
        .remove(files.map(({ name }) => `${folder}/${name}`)),
    );
}
async function publish(host, admin, event) {
  const client = await host.db();
  const fields = {
    title: event.title,
    description: event.description,
    category: event.category,
    venue_name: event.venue[0],
    address: event.venue[1],
    city: event.venue[2],
    hall: event.venue[3],
    customer_limit: event.limit ?? null,
    sessions: event.sessions,
    tickets: event.tickets.map(([name, taka, capacity, sale_ends_at], i) => ({
      name,
      price_minor: taka * 100,
      capacity: event.seating ? seatsOf(event, i) : capacity,
      sale_ends_at: sale_ends_at ?? null,
    })),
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
  // A poster's path holds its event's id, so the draft has to come first.
  const file = posterFile(event.key);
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
  if (event.seating) {
    const saved = unwrap(
      "Read the ticket types",
      await client
        .from("event_ticket_categories")
        .select("id,name")
        .eq("event_id", id),
    );
    ({ version } = unwrap(
      "Lay out the seats",
      await client.rpc("save_seating", {
        p_event: id,
        p_version: version,
        p_layout: {
          room: event.seating.room,
          categories: event.tickets.map(([name, taka]) => ({
            id: saved.find((one) => one.name === name).id,
            name,
            price_minor: taka * 100,
          })),
          sections: event.seating.sections.map(({ price, ...section }) => ({
            ...section,
            category: price,
          })),
        },
      }),
    ));
  }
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
/** Publishes what is missing and returns the id of every event by its key. */
async function publishAll(service, admin, people) {
  const ids = new Map();
  for (const name of Object.keys(hosts)) {
    const host = people[name];
    await approve(host, admin, hosts[name]);
    const client = await host.db();
    const list = async () =>
      unwrap(
        "Read the events",
        await client
          .from("events")
          .select("id,title,status")
          .eq("host_id", host.id),
      );
    const wanted = events.filter((event) => event.host === name);
    const before = await list();
    const missing = wanted.filter(
      ({ title }) =>
        !before.some((e) => e.title === title && e.status === "published"),
    );
    // What an interrupted run left behind was never public or bookable.
    for (const { id, title, status } of before)
      if (status !== "published" && missing.some((e) => e.title === title)) {
        await deletePosters(service, host.id, id);
        for (const [table, column] of [
          ["event_seats", "event_id"],
          ["events", "id"],
        ])
          unwrap(
            "Delete an unfinished draft",
            await service.from(table).delete().eq(column, id),
          );
      }
    await inTurns(
      // A real date can be over when somebody runs this later.
      missing.filter(({ sessions }) => sessions[0].starts_at > now()),
      3,
      async (event) => {
        await publish(host, admin, event).catch((error) => {
          throw new Error(`${event.title}: ${error.message}`);
        });
        console.log(`Published ${event.title}`);
      },
    );
    for (const { id, title, status } of await list()) {
      const event = wanted.find((one) => one.title === title);
      if (event && status === "published") ids.set(event.key, id);
    }
  }
  return ids;
}
const now = () => new Date().toISOString();

// Bookings ------------------------------------------------------------------
/** What is already there, read with SQL because most of it is closed to every key. */
async function readState() {
  const [{ state }] = await sql(
    `select jsonb_build_object(
      'opened', (select min(created_at) from public.profiles where id in ${ownHosts}),
      'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'event', s.event_id, 'starts_at', s.starts_at) order by s.starts_at), '[]')
        from public.event_sessions s join public.events e on e.id = s.event_id where e.host_id in ${ownHosts}),
      'bookings', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'key', b.idempotency_key, 'state', b.state,
          'tickets', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'status', t.status,
              'passed', t.holder_id is not null, 'in', c.ticket_id is not null) order by i.label, t.id), '[]')
            from public.booking_items i join public.tickets t on t.item_id = i.id
            left join public.ticket_check_ins c on c.ticket_id = t.id where i.booking_id = b.id))), '[]')
        from public.bookings b where b.customer_id in ${ownCustomers}),
      'promos', (select coalesce(jsonb_agg(p.event_id), '[]') from public.promo_campaigns p),
      'waiting', (select coalesce(jsonb_agg(w.event_id), '[]') from private.waitlist_entries w where w.customer_id in ${ownCustomers}),
      'ratings', (select coalesce(jsonb_agg(r.event_id || '/' || r.author_id), '[]') from private.ratings r)
    ) as state`,
    { readOnly: true },
  );
  return typeof state === "string" ? JSON.parse(state) : state;
}

/** Free seats side by side: the middle rows first, near the middle of the row. */
function chooseSeats(hall, category, count, words) {
  const free = hall.seats.filter(
    (seat) =>
      seat.available && !seat.accessible && seat.category_id === category,
  );
  const rows = Math.max(...free.map((seat) => seat.row_index));
  const aisles = new Map(
    hall.sections.map(({ name, aisles }) => [name, aisles]),
  );
  let best;
  for (let i = 0; i + count <= free.length; i++) {
    const group = free.slice(i, i + count);
    const [first, last] = [group[0], group.at(-1)];
    if (
      first.section !== last.section ||
      first.row_index !== last.row_index ||
      last.seat_number - first.seat_number !== count - 1
    )
      continue;
    const middle = (first.seat_number + last.seat_number) / 2;
    const score =
      Math.abs(first.row_index - rows * 0.55) * 1.2 +
      Math.abs(middle - (first.columns + 1) / 2) * 0.5 +
      ((aisles.get(first.section) ?? []).some(
        (after) => first.seat_number <= after && last.seat_number > after,
      )
        ? 1.5
        : 0) +
      chance(`${words}/${first.id}`) * 2.5;
    if (!best || score < best.score) best = { group, score };
  }
  return best?.group ?? free.slice(0, count);
}

async function buy({ service, buyer, session, hall, event, plan, known }) {
  const db = await buyer.db();
  for (let tries = 0; tries < 4; tries++) {
    const words = `real/${plan.key}/${tries}`;
    const before = known.get(idFrom(words));
    if (before && ["expired", "canceled"].includes(before.state)) continue;
    let booking;
    if (before)
      booking = unwrap(
        "Read a booking",
        await db.rpc("reservation", { p_id: before.id, p_release: false }),
      );
    else {
      const type = hall.categories.find(
        ({ name }) => name === event.tickets[plan.category][0],
      );
      const seats = event.seating
        ? chooseSeats(hall, type.id, plan.count, plan.key)
        : [];
      if (event.seating && seats.length < plan.count) return null;
      booking = unwrap(
        "Hold",
        await db.rpc("create_reservation", {
          p_session: session.id,
          p_key: idFrom(words),
          p_seats: seats.map(({ id }) => id),
          p_ga: event.seating
            ? []
            : [{ category_id: type.id, quantity: plan.count }],
        }),
      );
      for (const seat of seats) seat.available = false;
    }
    if (booking.state === "expired") continue;
    if (booking.state === "confirmed") return booking;
    if (plan.promo && !booking.promo_code && !booking.payment)
      booking = unwrap(
        "Use the promo code",
        await db.rpc("apply_checkout_promo", {
          p_id: booking.id,
          p_code: event.promo.code,
        }),
      );
    const attempt = unwrap(
      "Pay",
      await db.rpc("begin_demo_payment", {
        p_id: booking.id,
        p_key: idFrom(`${words}/pay`),
        p_quote_version: booking.quote_version,
        p_policy: booking.refund_policy.id,
      }),
    );
    unwrap(
      "Confirm the payment",
      await service.rpc("record_demo_callback", {
        p_provider_event: idFrom(`${words}/paid`),
        p_attempt: attempt.id,
        p_booking: booking.id,
        p_amount: attempt.amount_minor,
        p_currency: attempt.currency,
        p_outcome: "succeeded",
      }),
    );
    return booking;
  }
  return null;
}
async function sellAll(service, people, buyers, ids, state) {
  const known = new Map(state.bookings.map((one) => [one.key, one]));
  let sold = 0;
  await inTurns(events, 5, async (event) => {
    const id = ids.get(event.key);
    if (!id) return;
    const host = people[event.host];
    if (event.promo && !state.promos.includes(id))
      unwrap(
        "Add a promo code",
        await (
          await host.db()
        ).rpc("save_promo", {
          p_event: id,
          p_id: null,
          p_version: null,
          p_data: {
            ...event.promo,
            starts_at: new Date(Date.now() - 35 * day).toISOString(),
            ends_at: new Date(Date.now() + 60 * day).toISOString(),
            minimum_subtotal_minor: 0,
            usage_limit: 200,
            per_customer_limit: 3,
            enabled: true,
          },
        }),
      );
    const sessions = state.sessions.filter((one) => one.event === id);
    const halls = new Map();
    for (const plan of plans.get(event.key)) {
      const session = sessions[plan.session];
      const tries = [0, 1, 2, 3].map((n) =>
        known.get(idFrom(`real/${plan.key}/${n}`)),
      );
      if (tries.some((one) => one?.state === "confirmed")) continue;
      if (!session || Date.parse(session.starts_at) < Date.now()) continue;
      const buyer = buyers[plan.customer];
      const look = async () =>
        halls.set(
          session.id,
          unwrap(
            "Read the hall",
            await (
              await buyer.db()
            ).rpc("session_availability", { p_session: session.id }),
          ),
        );
      if (!halls.has(session.id)) await look();
      const order = { service, buyer, session, event, plan, known };
      const booking = await buy({
        ...order,
        hall: halls.get(session.id),
      }).catch(async (error) => {
        if (!error.message.includes("PT409")) throw error;
        // Somebody else was faster, or the sale of this ticket type has ended.
        await look();
        return buy({ ...order, hall: halls.get(session.id) }).catch((again) => {
          console.log(`Skipped a booking for ${event.title}: ${again.message}`);
          return null;
        });
      });
      if (booking) sold++;
    }
    if (event.waitlist && !state.waiting.includes(id)) {
      const holders = new Set(
        plans.get(event.key).map(({ customer }) => customer),
      );
      const [type] = unwrap(
        "Read the ticket types",
        await (
          await host.db()
        )
          .from("event_ticket_categories")
          .select("id")
          .eq("event_id", id),
      );
      for (const buyer of buyers
        .filter((_, index) => !holders.has(index))
        .slice(0, event.waitlist))
        unwrap(
          "Join the waitlist",
          await (
            await buyer.db()
          ).rpc("join_waitlist", {
            p_session: sessions[0].id,
            p_category: type.id,
            p_quantity: 2,
          }),
        );
    }
  });
  console.log(`${sold} new bookings.`);
}
/** The booking that came of a plan, if one did. */
const bookingOf = (state, plan) =>
  state.bookings.find(
    ({ key, state: now }) =>
      now === "confirmed" &&
      [0, 1, 2, 3].some((n) => key === idFrom(`real/${plan.key}/${n}`)),
  );

async function refundsAndTransfers(service, buyers, state) {
  for (const plan of calm) {
    const booking = bookingOf(state, plan);
    const buyer = buyers[plan.customer];
    if (!booking) continue;
    const untouched = booking.tickets.every(
      ({ status, passed }) => status === "valid" && !passed,
    );
    if (refunded.has(plan.key) && untouched) {
      const db = await buyer.db();
      const care = unwrap(
        "Read the refund options",
        await db.rpc("booking_care", { p_booking: booking.id }),
      );
      const option = care.options.find(({ eligible }) => eligible);
      if (!option?.refund_minor) continue;
      const refund = unwrap(
        "Ask for a refund",
        await db.rpc("request_refund", {
          p_booking: booking.id,
          p_key: idFrom(`real/${plan.key}/refund`),
          p_tickets: [option.id],
          p_mode: care.mode,
          p_amount: option.refund_minor,
          p_change: care.schedule?.id ?? null,
        }),
      );
      unwrap(
        "Pay the refund",
        await service.rpc("record_refund_callback", {
          p_reference: idFrom(`real/${plan.key}/refunded`),
          p_refund: refund.id,
          p_amount: refund.amount_minor,
          p_currency: "BDT",
          p_outcome: "succeeded",
        }),
      );
    }
    if (passedOn.has(plan.key) && untouched) {
      const friend = buyers[(plan.customer + 7) % buyers.length];
      const offer = unwrap(
        "Offer a ticket",
        await (
          await buyer.db()
        ).rpc("offer_ticket", {
          p_ticket: booking.tickets.at(-1).id,
          p_email: friend.email,
        }),
      );
      unwrap(
        "Accept a ticket",
        await (
          await friend.db()
        ).rpc("respond_to_transfer", { p_id: offer.id, p_action: "accept" }),
      );
    }
  }
}

// Dates ---------------------------------------------------------------------
/** When a sale was made: more of them lately, between 10 in the morning and 11 at
    night in Dhaka. For an evening that is over, before that evening. */
function saleTime(event, plan, opened) {
  const until = event.past
    ? Date.parse(event.past.starts_at) - 20 * hour
    : Date.parse(opened);
  const back = until - chance(`${plan.key}/day`) ** 1.4 * 29 * day;
  const midnight = Math.floor((back + 6 * hour) / day) * day - 6 * hour;
  const time = midnight + (10 + chance(`${plan.key}/hour`) * 13) * hour;
  return time < until ? time : time - day;
}
async function moveSales(ids, state) {
  const opened = Date.parse(state.opened);
  const rows = events.flatMap((event) =>
    ids.has(event.key)
      ? plans.get(event.key).flatMap((plan) => {
          const booking = bookingOf(state, plan);
          if (!booking) return [];
          const at = saleTime(event, plan, state.opened);
          const later = at + (0.2 + chance(`${plan.key}/later`) * 3) * day;
          return [
            {
              id: booking.id,
              at: new Date(at),
              after: new Date(Math.max(at + 60_000, Math.min(later, opened))),
            },
          ];
        })
      : [],
  );
  await sql(`begin;
    create temp table moved on commit drop as
      select b.id, r.at - b.confirmed_at as by, r.after
      from ${rowsOf(rows, "id uuid, at timestamptz, after timestamptz")}
      join public.bookings b on b.id = r.id
      where b.state = 'confirmed' and b.customer_id in ${ownCustomers}
        and abs(extract(epoch from r.at - b.confirmed_at)) > 1;
    update public.payment_receipts x set received_at = x.received_at + m.by
      from moved m join public.payment_attempts a on a.booking_id = m.id where x.attempt_id = a.id;
    update public.promo_redemptions x set updated_at = x.updated_at + m.by
      from moved m join public.payment_attempts a on a.booking_id = m.id where x.attempt_id = a.id;
    update public.payment_attempts x set created_at = x.created_at + m.by, expires_at = x.expires_at + m.by,
        accepted_refund_policy = x.accepted_refund_policy || jsonb_build_object('accepted_at', x.created_at + m.by)
      from moved m where x.booking_id = m.id;
    update public.booking_history x set created_at = x.created_at + m.by from moved m where x.booking_id = m.id;
    update private.refund_history x set created_at = m.after + (x.created_at - r.created_at)
      from private.refunds r join moved m on m.id = r.booking_id where x.refund_id = r.id;
    update private.refunds r set updated_at = m.after + (r.updated_at - r.created_at), created_at = m.after
      from moved m where r.booking_id = m.id;
    update private.ticket_transfers x set created_at = m.after, decided_at = m.after + (x.decided_at - x.created_at),
        expires_at = m.after + (x.expires_at - x.created_at)
      from public.tickets t join public.booking_items i on i.id = t.item_id join moved m on m.id = i.booking_id
      where x.ticket_id = t.id and x.state = 'accepted';
    update public.bookings b set created_at = b.created_at + m.by, expires_at = b.expires_at + m.by,
        confirmed_at = b.confirmed_at + m.by,
        accepted_refund_policy = b.accepted_refund_policy || jsonb_build_object('accepted_at', b.created_at + m.by)
      from moved m where b.id = m.id;
    -- The host was there, and the event was public, before anybody could buy.
    create temp table first_sale on commit drop as
      select event_id, min(created_at) - interval '1 day' as at from public.bookings
      where customer_id in ${ownCustomers} group by event_id;
    update public.event_reviews x set created_at = f.at + (x.created_at - e.created_at)
      from first_sale f join public.events e on e.id = f.event_id
      where x.event_id = e.id and e.host_id in ${ownHosts} and f.at < e.created_at;
    update public.events e set created_at = f.at, updated_at = f.at + (e.updated_at - e.created_at)
      from first_sale f where e.id = f.event_id and e.host_id in ${ownHosts} and f.at < e.created_at;
    commit;`);
}

/** Checks most people in, moves the evenings to when they took place, and lets the
    first customers write about them. */
async function endPastEvents(people, buyers, ids, state) {
  const over = events.filter((event) => event.past && ids.has(event.key));
  const ahead = over.filter((event) =>
    state.sessions.some(
      ({ event: id, starts_at }) =>
        id === ids.get(event.key) &&
        Date.parse(starts_at) !== Date.parse(event.past.starts_at),
    ),
  );
  for (const event of ahead) {
    const id = ids.get(event.key);
    const db = await people[event.host].db();
    const session = state.sessions.find((one) => one.event === id);
    const writers = authors(event, buyers).map(({ plan }) => plan.key);
    for (const plan of plans.get(event.key))
      for (const ticket of bookingOf(state, plan)?.tickets ?? [])
        if (
          !ticket.in &&
          (writers.includes(plan.key) ||
            chance(`${plan.key}/${ticket.id}/came`) < 0.88)
        ) {
          const { status } = unwrap(
            "Check in",
            await db.rpc("check_in_ticket", {
              p_event: id,
              p_session: session.id,
              p_code: ticket.code,
            }),
          );
          if (status !== "accepted")
            throw new Error(`${event.title}: a ticket was ${status}.`);
        }
  }
  if (ahead.length)
    await sql(`begin;
      -- Otherwise a session with bookings cannot move to a time that is over.
      set local session_replication_role = replica;
      create temp table over on commit drop as
        select r.* from ${rowsOf(
          ahead.map((event) => ({ id: ids.get(event.key), ...event.past })),
          "id uuid, starts_at timestamptz, ends_at timestamptz",
        )} join public.events e on e.id = r.id where e.host_id in ${ownHosts};
      update public.event_sessions s set starts_at = o.starts_at, ends_at = o.ends_at from over o where s.event_id = o.id;
      update public.bookings b set confirmed_starts_at = o.starts_at from over o where b.event_id = o.id and b.state = 'confirmed';
      update public.ticket_check_ins c
        set checked_in_at = o.starts_at + make_interval(secs => 600 - (hashtext(c.ticket_id::text) & 2047) * 1.5)
        from public.event_sessions s join over o on o.id = s.event_id where c.session_id = s.id;
      -- A reminder of an evening that is over is dropped, not sent.
      update private.notification_jobs j set run_at = o.starts_at - interval '1 day'
        from over o where j.event_id = o.id and j.kind = 'reminder' and j.state = 'queued';
      commit;`);
  const written = [];
  for (const event of over) {
    const id = ids.get(event.key);
    for (const [index, { buyer, review }] of authors(event, buyers).entries()) {
      if (state.ratings.includes(`${id}/${buyer.id}`)) continue;
      unwrap(
        "Write a review",
        await (
          await buyer.db()
        ).rpc("save_rating", {
          p_event: id,
          p_stars: review[0],
          p_body: review[1],
        }),
      );
      const after =
        (3 + index * 11 + chance(`${event.key}/${index}`) * 9) * hour;
      written.push({
        event_id: id,
        author_id: buyer.id,
        at: new Date(
          Math.min(Date.parse(event.past.ends_at) + after, Date.now() - hour),
        ),
      });
    }
  }
  if (written.length)
    await sql(`update private.ratings x set created_at = r.at, updated_at = r.at
      from ${rowsOf(written, "event_id uuid, author_id uuid, at timestamptz")}
      where x.event_id = r.event_id and x.author_id = r.author_id and x.author_id in ${ownCustomers};`);
}
/** Each review belongs to a different customer with a ticket. */
function authors(event, buyers) {
  const seen = new Set();
  const first = plans.get(event.key).filter(({ customer }) => {
    if (seen.has(customer)) return false;
    return seen.add(customer);
  });
  return event.reviews.map((review, index) => ({
    review,
    plan: first[index],
    buyer: buyers[first[index].customer],
  }));
}

async function write(service) {
  await preparePosters();
  const users = await allUsers(service);
  await deleteOldAdministrators(service, users);
  const people = {};
  for (const [name, { organizer }] of Object.entries(hosts))
    people[name] = await account(service, users, hostEmail(name), organizer);
  const ids = await withAdministrator(service, (admin) =>
    publishAll(service, admin, people),
  );
  const buyers = [];
  for (const [index, name] of customers.entries())
    buyers.push(await account(service, users, customerEmail(index), name));
  await sellAll(service, people, buyers, ids, await readState());
  // These are chosen among the bookings of all events, so not for one alone.
  if (!only) await refundsAndTransfers(service, buyers, await readState());
  const state = await readState();
  await moveSales(ids, state);
  await endPastEvents(people, buyers, ids, state);
  const { bookings } = await readState();
  console.log(
    `${ids.size} events, ${Object.keys(hosts).length} hosts, ${buyers.length} customers and ${bookings.filter((b) => b.state === "confirmed").length} paid bookings are on the site. Passwords are in ${accountsFile}. Now run "npm run worker:post-purchase" until it delivers nothing more.`,
  );
}

/** Deletes the made-up customers and what they did, then the events that no real
    account has a part in, then the hosts that have no event left. With a title it
    deletes that event and its bookings, and every account stays. */
async function remove(service) {
  const users = await allUsers(service);
  if (!only) await deleteOldAdministrators(service, users);
  const text = (words) => `'${words.replaceAll("'", "''")}'`;
  // A ticket that went from or to a real account ties that booking to it.
  const [{ found }] = await sql(
    `with mine as (select id from auth.users where id in ${ownCustomers}),
    ours as (select id, host_id, title from public.events where host_id in ${ownHosts}
      ${only ? `and title = ${text(only)}` : ""}),
    tied as (select distinct b.id, b.event_id from public.bookings b join public.booking_items i on i.booking_id = b.id
      join public.tickets t on t.item_id = i.id
      where b.customer_id in (select id from mine) and t.holder_id not in (select id from mine)),
    kept as (select id from ours o where exists (select 1 from public.bookings b where b.event_id = o.id
        and (b.customer_id not in (select id from mine) or b.id in (select id from tied)))
      or exists (select 1 from private.waitlist_entries w where w.event_id = o.id and w.customer_id not in (select id from mine))),
    gone as (select id from public.bookings where customer_id in (select id from mine) and id not in (select id from tied)
      ${only ? "and event_id in (select id from ours where id not in (select id from kept))" : ""}),
    busy as (select customer_id as id from public.bookings where id in (select id from tied)
      union select t.holder_id from public.tickets t join public.booking_items i on i.id = t.item_id
        where t.holder_id is not null and i.booking_id not in (select id from gone))
    select jsonb_build_object(
      'events', (select coalesce(jsonb_agg(to_jsonb(o)), '[]') from ours o where id not in (select id from kept)),
      'kept', (select coalesce(jsonb_agg(o.title), '[]') from ours o where id in (select id from kept)),
      'bookings', (select coalesce(jsonb_agg(id), '[]') from gone),
      'people', (select coalesce(jsonb_agg(id), '[]') from mine where ${only ? "false" : "id not in (select id from busy)"})) as found`,
    { readOnly: true },
  );
  const {
    events: gone,
    kept,
    bookings,
    people,
  } = typeof found === "string" ? JSON.parse(found) : found;
  if (only && !gone.length && !kept.length) {
    console.log(`No event of these hosts is called ${only}.`);
    return;
  }
  const list = (ids) =>
    rowsOf(
      ids.map((id) => ({ id })),
      "id uuid",
    );
  await sql(`begin;
    create temp table e on commit drop as select v.id from ${list(gone.map(({ id }) => id))} join public.events v on v.id = r.id where v.host_id in ${ownHosts};
    create temp table b on commit drop as select v.id from ${list(bookings)} join public.bookings v on v.id = r.id where v.customer_id in ${ownCustomers};
    create temp table p on commit drop as select id from auth.users where ${only ? "false" : `id in ${ownCustomers}`};
    create temp table t on commit drop as select x.id from public.tickets x join public.booking_items i on i.id = x.item_id where i.booking_id in (select id from b);
    create temp table rated on commit drop as select id from private.ratings
      where author_id in (select id from p) or event_id in (select id from e) or ticket_id in (select id from t);
    create temp table passed on commit drop as select id from private.ticket_transfers where ticket_id in (select id from t);
    create temp table waiting on commit drop as select id from private.waitlist_entries where customer_id in (select id from p) or event_id in (select id from e);
    create temp table notes on commit drop as select id from private.notification_jobs where recipient in (select id from p)
      or event_id in (select id from e) or booking_id in (select id from b) or ticket_id in (select id from t)
      or transfer_id in (select id from passed) or waitlist_id in (select id from waiting);
    create temp table back on commit drop as select id from private.refunds where booking_id in (select id from b);
    create temp table paid on commit drop as select id from public.payment_attempts where booking_id in (select id from b);
    create temp table settled on commit drop as select distinct payout_id as id from private.payout_rows where ticket_id in (select id from t);
    delete from private.notification_inbox where job_id in (select id from notes);
    delete from private.notification_attempts where job_id in (select id from notes);
    delete from private.notification_jobs where id in (select id from notes);
    delete from private.rating_reports where rating_id in (select id from rated) or reporter_id in (select id from p);
    delete from private.rating_decisions where rating_id in (select id from rated);
    delete from private.ratings where id in (select id from rated);
    delete from private.ticket_transfers where id in (select id from passed);
    -- A payout that was decided never changes, except here, with its sales.
    set local session_replication_role = replica;
    delete from private.payout_rows where payout_id in (select id from settled);
    delete from private.payouts where id in (select id from settled);
    -- The history of points never changes either, except here, with its bookings.
    delete from private.point_entries where booking_id in (select id from b) or customer_id in (select id from p);
    delete from private.complaint_messages where complaint_id in (select id from private.complaints where booking_id in (select id from b));
    delete from private.complaints where booking_id in (select id from b);
    set local session_replication_role = origin;
    delete from private.refund_history where refund_id in (select id from back);
    delete from private.refund_items where refund_id in (select id from back);
    delete from private.refunds where id in (select id from back);
    delete from private.legacy_refund_reviews where booking_id in (select id from b);
    delete from private.schedule_decisions where booking_id in (select id from b)
      or change_id in (select c.id from private.session_changes c join public.event_sessions s on s.id = c.session_id where s.event_id in (select id from e));
    delete from private.session_changes where session_id in (select id from public.event_sessions where event_id in (select id from e));
    delete from private.session_operations where event_id in (select id from e);
    delete from private.waitlist_entries where id in (select id from waiting);
    delete from public.ticket_check_ins where ticket_id in (select id from t);
    delete from public.tickets where id in (select id from t);
    delete from public.promo_redemptions where attempt_id in (select id from paid);
    delete from public.payment_receipts where attempt_id in (select id from paid);
    delete from public.payment_attempts where id in (select id from paid);
    delete from public.booking_history where booking_id in (select id from b);
    delete from public.booking_items where booking_id in (select id from b);
    delete from public.bookings where id in (select id from b);
    delete from public.promo_campaigns where event_id in (select id from e);
    delete from private.refund_policies where event_id in (select id from e);
    delete from public.event_seats where event_id in (select id from e);
    delete from public.events where id in (select id from e);
    commit;`);
  for (const id of people)
    await deleteUser(service, { id, email: "a customer" });
  for (const name of Object.keys(hosts)) {
    const user = users.find(({ email }) => email === hostEmail(name));
    if (!user) continue;
    const left = unwrap(
      "Read the events that stay",
      await service.from("events").select("id").eq("host_id", user.id),
    );
    // Also what a run left behind that stopped here.
    const folders = unwrap(
      "List posters",
      await service.storage.from(bucket).list(user.id),
    );
    for (const folder of folders)
      if (
        !left.some(({ id }) => id === folder.name) &&
        (!only || gone.some(({ id }) => id === folder.name))
      )
        await deletePosters(service, user.id, folder.name);
    // Deleting a host deletes its events, so one that still has some stays.
    if (!only && !left.length) await deleteUser(service, user);
  }
  console.log(
    `Deleted ${gone.length} events, ${bookings.length} bookings and ${people.length} customers.`,
  );
  for (const title of kept)
    console.log(`Kept ${title}: a real account has booked it or waits for it.`);
}

if (mode === "--plan") showPlan();
else {
  if (!url || !publicKey)
    throw new Error("Fill .env.local first. See docs/setup.md.");
  if (!process.env.SUPABASE_SECRET_KEY)
    throw new Error(
      "Put SUPABASE_SECRET_KEY in .env.seed.local first. See docs/setup.md.",
    );
  mkdirSync(".qa", { recursive: true });
  const service = connect(process.env.SUPABASE_SECRET_KEY);
  await (mode === "--write" ? write(service) : remove(service));
}
