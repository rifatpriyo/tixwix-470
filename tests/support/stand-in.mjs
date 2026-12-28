// Enough of Supabase's HTTP API to run the site without a Supabase project: the
// real migrations in an embedded PostgreSQL, behind the few Auth and REST calls
// the site makes. It is a stand-in for browser tests, not a copy of Supabase:
// nothing here proves that hosted Auth, Storage or PostgREST behave the same.
//   node tests/support/stand-in.mjs <port> [migration]
// With the name of a migration, the database is as it was before that one: it and
// every later one are left out.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import { PGlite } from "@electric-sql/pglite";

const port = Number(process.argv[2]);
const before = process.argv[3];
const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
/** Made up, and only good for this process. */
const keys = {
  sb_publishable_standin: "anon",
  sb_secret_standin: "service_role",
};

const db = new PGlite();
await db.exec(read("tests/support/reservation-fixture.sql"));
await db.exec(`
  grant usage on schema public, auth to service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
`);
const migrations = readdirSync(
  new URL("../../supabase/migrations", import.meta.url),
)
  .filter((file) => file.endsWith(".sql"))
  .sort();
if (before && !migrations.includes(before))
  throw new Error(`There is no migration ${before}.`);
for (const file of migrations.slice(
  0,
  before ? migrations.indexOf(before) : undefined,
))
  await db.exec(read(`supabase/migrations/${file}`));

const users = new Map();
const sessions = new Map();
/** Addresses that start with "needs-code-" register as if "Confirm email" was on.
    No email is sent: the code is always 123456. */
const waiting = new Map();
const calls = [];
/** Uploaded files by path. Who may see them is up to the rules in the database. */
const files = new Map();

/** Runs a query as one database role and, inside it, one signed-in person. */
const as = (role, person, sql, values = []) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
      person ?? "",
    ]);
    return (await tx.query(sql, values)).rows;
  });
const name = (value) => {
  if (!/^[a-z_][a-z_0-9]*$/.test(value)) throw new Error(`Name: ${value}`);
  return `"${value}"`;
};

async function register(email, password, metadata) {
  const user = {
    id: randomUUID(),
    aud: "authenticated",
    role: "authenticated",
    email,
    app_metadata: {},
    user_metadata: metadata,
    created_at: new Date().toISOString(),
  };
  await db.query(
    "insert into auth.users(id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, now())",
    [user.id, user.email, user.user_metadata],
  );
  users.set(user.email, { user, password });
  return user;
}
async function addUser(role) {
  const email = `${role}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `${randomUUID()}Aa1!`;
  const { id } = await register(email, password, { display_name: role });
  return { role, id, email, password };
}

/** A published event of its own with five people around it, so that tests can
    run side by side: 4 x 6 seats at BDT 500 and 5 standing tickets at BDT 250. */
let halls = 0;
async function seed() {
  const people = [];
  for (const role of ["admin", "host", "customer", "customer_b", "other"])
    people.push(await addUser(role));
  const [admin, host] = people;
  await db.query(
    "insert into public.user_roles(user_id, role) values ($1, 'admin')",
    [admin.id],
  );
  const call = async (person, sql, values) =>
    (
      await as(
        "authenticated",
        person.id,
        `select to_jsonb(r) v from ${sql} r`,
        values,
      )
    )[0].v;
  const application = await call(
    host,
    "public.submit_host_application(p_organizer_name => 'Stand-in Hall', p_contact_email => 'host@example.test', p_contact_phone => '+8801712345678', p_description => 'We organize small concerts and community cultural events in Dhaka.')",
  );
  await call(
    admin,
    "public.review_host_application(p_application_id => $1, p_decision => 'approved', p_feedback => null)",
    [application.id],
  );
  const event = await call(
    host,
    "public.save_event(p_id => null, p_version => null, p_data => $1)",
    [
      {
        title: `Concert Hall Demo ${randomUUID().slice(0, 8)}`,
        description: "Four rows, two sessions, and separate general admission.",
        category: "concert",
        venue_name: "Demo Concert Hall",
        address: "Dhanmondi, Dhaka",
        city: "Dhaka",
        // All are at the same time. An older database takes no notice of this.
        hall: `Hall ${++halls}`,
        starts_at: "2099-12-20T14:00:00+06:00",
        ends_at: "2099-12-20T16:00:00+06:00",
        ticket_name: "Numbered seats",
        price_minor: 50000,
        capacity: 24,
      },
    ],
  );
  const { rows } = await db.query(
    "select id from public.event_ticket_categories where event_id = $1",
    [event.id],
  );
  await call(
    host,
    "public.assign_seating(p_event => $1, p_version => $2, p_category => $3, p_rows => 4, p_columns => 6)",
    [event.id, event.version, rows[0].id],
  );
  await db.query(
    "insert into public.event_sessions(event_id, starts_at, ends_at) values ($1, '2099-12-20T18:00:00+06:00', '2099-12-20T20:00:00+06:00')",
    [event.id],
  );
  await db.query(
    "insert into public.event_ticket_categories(event_id, name, price_minor, capacity) values ($1, 'General admission', 25000, 5)",
    [event.id],
  );
  const move =
    "public.transition_event(p_id => $1, p_version => $2, p_action => $3, p_feedback => null)";
  await call(host, move, [event.id, 2, "submit"]);
  await call(admin, move, [event.id, 3, "publish"]);
  return { event_id: event.id, slug: event.slug, users: people };
}

/** Moves a sale, with its payment, some days into the past. The real site cannot
    do this. A report about the last month needs it, because everything here is
    bought in the same minute. */
async function moveSale({ booking, days }) {
  const { affectedRows } = await db.query(
    `with paid as (
      update public.payment_attempts set created_at = created_at - make_interval(days => $2)
      where booking_id = $1)
    update public.bookings set created_at = created_at - make_interval(days => $2),
      confirmed_at = confirmed_at - make_interval(days => $2)
    where id = $1 and state = 'confirmed'`,
    [booking, days],
  );
  return affectedRows ? [204] : [404, { message: "No such sale" }];
}

/** Lets an event be over: its last session ended so many days ago, and each one
    before it a day earlier. The real site can only wait. */
async function endEvent({ event_id, days = 0 }) {
  const moved = await db.transaction(async (tx) => {
    // Otherwise a session with bookings cannot be moved to a time that is over.
    await tx.exec("set local session_replication_role = replica");
    const { affectedRows } = await tx.query(
      `with moved as (
        select id, now() - make_interval(days => $2::int
          + (row_number() over (order by starts_at desc) - 1)::int) as over
        from public.event_sessions where event_id = $1 and canceled_at is null)
      update public.event_sessions s
      set starts_at = over - interval '3 hours', ends_at = over - interval '1 minute'
      from moved where moved.id = s.id`,
      [event_id, days],
    );
    await tx.query(
      `update public.bookings b set confirmed_starts_at = s.starts_at
      from public.event_sessions s
      where s.id = b.session_id and b.event_id = $1 and b.state = 'confirmed'`,
      [event_id],
    );
    return affectedRows;
  });
  return moved ? [204] : [404, { message: "No such event" }];
}

function signIn({ email, password }) {
  const found = users.get(email);
  if (!found || found.password !== password) return null;
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = [
    part({ alg: "HS256", typ: "JWT" }),
    part({
      sub: found.user.id,
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      jti: randomUUID(),
    }),
    "c3RhbmQtaW4",
  ].join(".");
  sessions.set(token, found.user);
  return {
    access_token: token,
    token_type: "bearer",
    expires_in: 3600,
    refresh_token: randomUUID(),
    user: found.user,
  };
}

async function callFunction(role, person, fn, args) {
  const names = Object.keys(args);
  const { rows } = await db.query(
    "select proargnames as args, proretset as many, prorettype = 'void'::regtype as nothing from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace",
    [fn],
  );
  const found = rows.find((row) =>
    names.every((arg) => row.args?.includes(arg)),
  );
  if (!found)
    return [404, { code: "PGRST202", message: `No function public.${fn}` }];
  const list = names.map((arg, index) => `${name(arg)} => $${index + 1}`);
  const call = `public.${name(fn)}(${list.join(", ")})`;
  if (found.nothing) {
    await as(role, person, `select ${call}`, Object.values(args));
    return [204];
  }
  const values = (
    await as(
      role,
      person,
      `select to_jsonb(r) v from ${call} r`,
      Object.values(args),
    )
  ).map(({ v }) => v);
  return [200, found.many ? values : (values[0] ?? null)];
}

/** Reads, simple inserts and deletes, with the filters the site uses. */
async function useTable(role, person, request, table, query, body) {
  const { method } = request;
  const single = request.headers.accept?.includes("vnd.pgrst.object");
  const values = [];
  if (method === "POST") {
    for (const row of [body].flat()) {
      const columns = Object.keys(row);
      await as(
        role,
        person,
        `insert into public.${name(table)}(${columns.map(name)}) values (${columns.map((_, i) => `$${i + 1}`)})`,
        Object.values(row),
      );
    }
    return [201];
  }
  if (!["GET", "DELETE"].includes(method))
    throw new Error(`${method} ${table} is not covered.`);
  const filters = [];
  for (const [key, value] of query) {
    if (["select", "order", "limit", "offset"].includes(key)) continue;
    const [, op, operand] = value.match(/^(eq|neq|in)\.(.*)$/s) ?? [];
    if (!op) throw new Error(`Filter ${key}=${value} is not covered.`);
    filters.push(
      op === "in"
        ? `${name(key)}::text = any($${values.push(
            operand
              .slice(1, -1)
              .split(",")
              .map((v) => v.replace(/^"|"$/g, "")),
          )}::text[])`
        : `${name(key)}::text ${op === "eq" ? "=" : "<>"} $${values.push(operand)}`,
    );
  }
  if (method === "DELETE") {
    if (!filters.length) throw new Error("A delete needs a filter.");
    await as(
      role,
      person,
      `delete from public.${name(table)} where ${filters.join(" and ")}`,
      values,
    );
    return [204];
  }
  const columns = (query.get("select") ?? "*")
    .split(",")
    .map((column) => (column === "*" ? "*" : name(column)));
  const order = query
    .get("order")
    ?.split(",")
    .map((part) => {
      const [column, direction] = part.split(".");
      return `${name(column)} ${direction === "desc" ? "desc" : "asc"}`;
    });
  const from = `from public.${name(table)}
      ${filters.length ? `where ${filters.join(" and ")}` : ""}`;
  const headers = {};
  if (request.headers.prefer?.includes("count=exact")) {
    const [{ n }] = await as(
      role,
      person,
      `select count(*)::int n ${from}`,
      values,
    );
    headers["Content-Range"] = `*/${n}`;
  }
  const rows = await as(
    role,
    person,
    `select to_jsonb(q) v from (select ${columns} ${from}
      ${order ? `order by ${order}` : ""}
      limit ${Number(query.get("limit") ?? 1000)} offset ${Number(query.get("offset") ?? 0)}) q`,
    values,
  );
  if (!single) return [200, rows.map(({ v }) => v), headers];
  return rows.length === 1
    ? [200, rows[0].v]
    : [406, { code: "PGRST116", message: `${rows.length} rows` }];
}

/** The poster bucket: one file at a time, never replaced. */
async function useStorage(role, person, request, path, body) {
  const known = "bucket_id = 'event-posters' and name = $1";
  if (request.method === "POST") {
    await as(
      role,
      person,
      "insert into storage.objects(bucket_id, name) values ('event-posters', $1)",
      [path],
    );
    files.set(path, { body, type: request.headers["content-type"] });
    return [200, { Key: `event-posters/${path}`, Id: randomUUID() }];
  }
  const seen = await as(
    role,
    person,
    `select 1 from storage.objects where ${known}`,
    [path],
  );
  const file = seen.length && files.get(path);
  return file
    ? [200, file.body, { "Content-Type": file.type }]
    : [400, { statusCode: "404", message: "Object not found" }];
}
/** The two calls about many posters at once, for the secret key: what is in a
    folder, and removing. */
async function manageStorage(request, body) {
  if (request.method === "DELETE") {
    const { rows } = await db.query(
      "delete from storage.objects where bucket_id = 'event-posters' and name = any($1::text[]) returning name",
      [body.prefixes],
    );
    for (const row of rows) files.delete(row.name);
    return [200, rows];
  }
  const { rows } = await db.query(
    `select distinct split_part(substr(name, length($1) + 1), '/', 1) as name
    from storage.objects where bucket_id = 'event-posters' and starts_with(name, $1)`,
    [`${body.prefix}/`],
  );
  return [200, rows];
}
/** Making, changing and removing accounts with the secret key. */
async function manageUsers(request, id, body) {
  if (request.method === "GET")
    return [200, { users: [...users.values()].map(({ user }) => user) }];
  if (request.method === "POST")
    return [200, await register(body.email, body.password, body.user_metadata)];
  const [email, found] =
    [...users].find(([, { user }]) => user.id === id) ?? [];
  if (request.method === "PUT") {
    found.password = body.password ?? found.password;
    return [200, found.user];
  }
  await db.query("delete from auth.users where id = $1", [id]);
  users.delete(email);
  return [200, {}];
}

async function answer(request, url, body) {
  const { pathname, searchParams } = url;
  if (pathname === "/stand-in/calls") return [200, calls];
  if (pathname === "/stand-in/seed") return [200, await seed()];
  if (pathname === "/stand-in/move-sale") return moveSale(body);
  if (pathname === "/stand-in/end-event") return endEvent(body);
  // What the owner of a project can do with the Supabase CLI.
  if (pathname === "/stand-in/sql")
    return [200, (await db.exec(body.sql)).at(-1)?.rows ?? []];
  const bearer = (request.headers.authorization ?? "").replace("Bearer ", "");
  const person = sessions.get(bearer);
  const role = person
    ? "authenticated"
    : (keys[request.headers.apikey] ?? keys[bearer]);
  if (!role) return [401, { message: "Invalid API key" }];
  calls.push(`${request.method} ${pathname}`);
  if (pathname === "/auth/v1/token") {
    if (waiting.get(body.email)?.password === body.password)
      return [
        400,
        { error_code: "email_not_confirmed", msg: "Email not confirmed" },
      ];
    const session = signIn(body);
    return session
      ? [200, session]
      : [
          400,
          { code: "invalid_credentials", message: "Invalid login credentials" },
        ];
  }
  if (pathname === "/auth/v1/signup") {
    if (users.has(body.email))
      return [422, { error_code: "user_already_exists", msg: "Registered" }];
    if (body.email.startsWith("needs-code-")) {
      waiting.set(body.email, body);
      return [200, { id: randomUUID(), email: body.email }];
    }
    await register(body.email, body.password, body.data ?? {});
    return [200, signIn(body)];
  }
  if (pathname === "/auth/v1/recover") return [200, {}];
  if (pathname === "/auth/v1/verify" && body.type === "recovery") {
    const found = users.get(body.email);
    return found && body.token === "123456"
      ? [200, signIn({ email: body.email, password: found.password })]
      : [403, { error_code: "otp_expired", msg: "Token has expired" }];
  }
  if (pathname === "/auth/v1/verify") {
    const found = waiting.get(body.email);
    if (!found || body.token !== "123456")
      return [403, { code: "otp_expired", message: "Token has expired" }];
    waiting.delete(body.email);
    await register(found.email, found.password, found.data ?? {});
    return [200, signIn(found)];
  }
  if (pathname === "/auth/v1/resend") return [200, {}];
  const [admin, , id] =
    pathname.match(/^\/auth\/v1\/admin\/users(\/([0-9a-f-]+))?$/) ?? [];
  if (admin)
    return role === "service_role"
      ? manageUsers(request, id, body)
      : [403, { code: "not_admin", message: "User not allowed" }];
  if (pathname === "/auth/v1/user" && request.method === "PUT" && person) {
    users.get(person.email).password = body.password;
    return [200, person];
  }
  if (pathname === "/auth/v1/user")
    return person ? [200, person] : [401, { message: "No session" }];
  if (pathname === "/auth/v1/logout") {
    sessions.delete(bearer);
    return [204];
  }
  const [, fn] = pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/) ?? [];
  if (fn)
    return callFunction(
      role,
      person?.id,
      fn,
      Buffer.isBuffer(body) ? {} : body,
    );
  const [, table] = pathname.match(/^\/rest\/v1\/(\w+)$/) ?? [];
  if (table)
    return useTable(role, person?.id, request, table, searchParams, body);
  if (
    pathname === "/storage/v1/object/list/event-posters" ||
    (pathname === "/storage/v1/object/event-posters" &&
      request.method === "DELETE")
  )
    return role === "service_role"
      ? manageStorage(request, body)
      : [403, { statusCode: "403", message: "Not covered for this role." }];
  const [, path] =
    pathname.match(/^\/storage\/v1\/object\/event-posters\/(.+)$/) ?? [];
  if (path) return useStorage(role, person?.id, request, path, body);
  return [404, { message: `${pathname} is not covered.` }];
}

http
  .createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const sent = Buffer.concat(chunks);
    const text = request.headers["content-type"]?.includes("json");
    let status, result, headers;
    try {
      [status, result, headers] = await answer(
        request,
        new URL(request.url, "http://stand-in"),
        text && sent.length ? JSON.parse(sent) : sent,
      );
    } catch (error) {
      // PostgREST turns "PT409" into 409; the site itself reads the code.
      status = Number(error.code?.match(/^PT(\d{3})$/)?.[1] ?? 400);
      if (!error.code) console.error(error);
      result = { code: error.code, message: error.message };
    }
    response.writeHead(status, {
      "Content-Type": "application/json",
      ...headers,
    });
    response.end(
      result === undefined || Buffer.isBuffer(result)
        ? result
        : JSON.stringify(result),
    );
  })
  .listen(port, "127.0.0.1", () => console.log(`Stand-in on ${port}`));
