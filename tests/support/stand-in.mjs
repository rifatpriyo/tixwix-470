// Enough of Supabase's HTTP API to run the site without a Supabase project: the
// real migrations in an embedded PostgreSQL, behind the few Auth and REST calls
// the site makes. It is a stand-in for browser tests, not a copy of Supabase:
// nothing here proves that hosted Auth, Storage or PostgREST behave the same.
//   node tests/support/stand-in.mjs <port>
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import { PGlite } from "@electric-sql/pglite";

const port = Number(process.argv[2]);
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
for (const file of readdirSync(
  new URL("../../supabase/migrations", import.meta.url),
).sort())
  if (file.endsWith(".sql")) await db.exec(read(`supabase/migrations/${file}`));

const users = new Map();
const sessions = new Map();
const calls = [];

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

async function addUser(role) {
  const user = {
    id: randomUUID(),
    aud: "authenticated",
    role: "authenticated",
    email: `${role}-${randomUUID().slice(0, 8)}@example.test`,
    app_metadata: {},
    user_metadata: { display_name: role },
    created_at: new Date().toISOString(),
  };
  const password = `${randomUUID()}Aa1!`;
  await db.query(
    "insert into auth.users(id, raw_user_meta_data, email_confirmed_at) values ($1, $2, now())",
    [user.id, user.user_metadata],
  );
  users.set(user.email, { user, password });
  return { role, id: user.id, email: user.email, password };
}

/** A published event of its own with four people around it, so that tests can
    run side by side: 4 x 6 seats at BDT 500 and 5 standing tickets at BDT 250. */
async function seed() {
  const people = [];
  for (const role of ["admin", "host", "customer", "customer_b"])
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

/** Reads and simple inserts, with the filters the site uses. */
async function useTable(role, person, method, table, query, body, single) {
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
  if (method !== "GET") throw new Error(`${method} ${table} is not covered.`);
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
  const rows = await as(
    role,
    person,
    `select to_jsonb(q) v from (select ${columns} from public.${name(table)}
      ${filters.length ? `where ${filters.join(" and ")}` : ""}
      ${order ? `order by ${order}` : ""}
      limit ${Number(query.get("limit") ?? 1000)} offset ${Number(query.get("offset") ?? 0)}) q`,
    values,
  );
  if (!single) return [200, rows.map(({ v }) => v)];
  return rows.length === 1
    ? [200, rows[0].v]
    : [406, { code: "PGRST116", message: `${rows.length} rows` }];
}

async function answer(request, url, body) {
  const { pathname, searchParams } = url;
  if (pathname === "/stand-in/calls") return [200, calls];
  if (pathname === "/stand-in/seed") return [200, await seed()];
  const bearer = (request.headers.authorization ?? "").replace("Bearer ", "");
  const person = sessions.get(bearer);
  const role = person
    ? "authenticated"
    : (keys[request.headers.apikey] ?? keys[bearer]);
  if (!role) return [401, { message: "Invalid API key" }];
  calls.push(`${request.method} ${pathname}`);
  if (pathname === "/auth/v1/token") {
    const session = signIn(body);
    return session
      ? [200, session]
      : [
          400,
          { code: "invalid_credentials", message: "Invalid login credentials" },
        ];
  }
  if (pathname === "/auth/v1/user")
    return person ? [200, person] : [401, { message: "No session" }];
  if (pathname === "/auth/v1/logout") {
    sessions.delete(bearer);
    return [204];
  }
  const [, fn] = pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/) ?? [];
  if (fn) return callFunction(role, person?.id, fn, body ?? {});
  const [, table] = pathname.match(/^\/rest\/v1\/(\w+)$/) ?? [];
  if (table)
    return useTable(
      role,
      person?.id,
      request.method,
      table,
      searchParams,
      body,
      request.headers.accept?.includes("vnd.pgrst.object"),
    );
  return [404, { message: `${pathname} is not covered.` }];
}

http
  .createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    let status, result;
    try {
      [status, result] = await answer(
        request,
        new URL(request.url, "http://stand-in"),
        chunks.length ? JSON.parse(Buffer.concat(chunks)) : null,
      );
    } catch (error) {
      // PostgREST turns "PT409" into 409; the site itself reads the code.
      status = Number(error.code?.match(/^PT(\d{3})$/)?.[1] ?? 400);
      if (!error.code) console.error(error);
      result = { code: error.code, message: error.message };
    }
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(result === undefined ? undefined : JSON.stringify(result));
  })
  .listen(port, "127.0.0.1", () => console.log(`Stand-in on ${port}`));
