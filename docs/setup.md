# TixWix setup and verification

**Applies to TixWix version 0.1** (`0.1.0` in package metadata).

[Back to project overview](../README.md) | [Architecture](architecture.md) | [Verification report](sprint-1-division-1.md)

Run commands from the repository root. This guide covers a fresh checkout, Supabase configuration, administrator setup, tests, and how to publish the site.

## Run locally

Use Node **22.23.4** (`.nvmrc`) or a supported Node 24 LTS release. Verification used Node 22.23.4. Select a supported runtime before using the commands below.

```powershell
npm ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
# On a new checkout, fill the three application values in .env.local.
npm run dev
```

Open `http://127.0.0.1:3000`. Keep this address consistent with `APP_URL`. An already configured workspace has an ignored `.env.local` containing the project URL and publishable key; preserve it. Each fresh checkout needs its own configuration. Without Supabase configuration, public pages still render and authentication forms clearly indicate that setup is required. Protected APIs deny access. There is no mock database or development backdoor.

Application environment variables:

| Name                                   | Value                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL from Project Settings → API                                       |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project publishable key (or legacy anon key), never a secret/service-role key          |
| `APP_URL`                              | Exact application origin, e.g. `http://127.0.0.1:3000` or your HTTPS deployment origin |

The application uses the caller's Supabase identity for database access. Only the test payments need a service key, on the server. The optional `SUPABASE_TEST_*` variables are only for a separate test project; do not configure them on Vercel.

## Supabase setup

The current development project is already configured. The steps below are for a fresh project; do not reapply the creation migration to the configured project. Current local settings are Site URL `http://127.0.0.1:3000`, callback/confirmation URLs for both loopback hostnames, and an eight-character password minimum. Since 27 December 2026 the hosted project asks for a code by email (see below).

1. Create a Supabase project dedicated to TixWix. Keep the database password private.
2. Open the SQL Editor as project owner and execute `supabase/migrations/202611040001_division1.sql` **once**, or apply it through the Supabase CLI migration workflow below. It creates application tables and policies, backfills existing users as customers, and adds the Auth user trigger. It does not reset the database.
3. Copy the project URL and publishable key into `.env.local`.
4. In Authentication → URL Configuration, set Site URL to the actual app origin. Add these redirect URLs for each environment you use:
   - `http://127.0.0.1:3000/auth/callback`
   - `http://127.0.0.1:3000/auth/confirm`
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/confirm`
   - `https://YOUR-PREVIEW-DOMAIN/auth/callback`
   - `https://YOUR-PREVIEW-DOMAIN/auth/confirm`
5. In Authentication → Providers → Email, choose whether Confirm email is enabled. The application handles both settings. Configure SMTP for reliable verification delivery before a public launch; provider delivery limits still apply.
6. Register a customer. With confirmation enabled, type the code from the email (see below). With confirmation disabled, registration creates a session immediately.
7. Register a separate administrator account, verify its email, and follow the bootstrap procedure below.

### Code by email

With "Confirm email" on, somebody who registers gets a code by email and types it on the site. In the Supabase dashboard:

1. **Authentication → Emails → SMTP Settings:** turn on custom SMTP. Host `smtp.gmail.com`, port `465`, username and sender address the Gmail account of `TIXWIX_EMAIL_USER`, sender name `TixWix`, password its app password (`TIXWIX_EMAIL_PASSWORD` in `.env.local`).
2. **Authentication → Emails → Confirm signup:** subject `Your TixWix code`, and this body:

   ```html
   <h2>Welcome to TixWix</h2>
   <p>Your code is</p>
   <p style="font-size:32px;font-weight:bold;letter-spacing:4px">
     {{ .Token }}
   </p>
   <p>
     Type it on the TixWix page to finish your account. If this was not you,
     ignore this email.
   </p>
   ```

3. **Authentication → Emails → Reset password:** subject `Your TixWix password code`, and this body:

   ```html
   <h2>Choose a new password</h2>
   <p>Your code is</p>
   <h1>{{ .Token }}</h1>
   <p>
     Type it on the TixWix page and choose a new password. If this was not you,
     ignore this email.
   </p>
   ```

4. **Authentication → Providers → Email:** turn on "Confirm email".

Accounts from before stay confirmed. Supabase allows 30 of these emails an hour at first (Authentication → Rate Limits), and Gmail 500 emails a day for these and the notices together. `/auth/callback` and `/auth/confirm` still accept the older links. An address that already has an account gets no code, and the site says so. The code steps are `src/components/confirm-email.tsx` and `forgot-password.tsx`; in `test:flow`, an address that starts with `needs-code-` is asked for `123456`.

### Optional CLI workflow

Using the official Supabase CLI 3:

```powershell
npx supabase@3.0.0 login
npx supabase@3.0.0 migration list --remote=YOUR_PROJECT_REF
npx supabase@3.0.0 migration up --remote=YOUR_PROJECT_REF
```

Inspect the migration history and pending SQL before applying migrations. The current project's migration history already records `202611040001`. If you used the SQL Editor for a different project, reconcile migration history before adopting CLI deployment; do not apply the same creation migration twice. Never run `supabase db reset` against a shared or production database.

For an isolated local Supabase stack, install Docker and the CLI, then run `supabase start` and `supabase migration up --local`. `supabase/config.toml` configures local ports and email confirmation. Obtain local keys with `supabase status`. The hosted development project was configured and migrated with Supabase CLI 3.0.0. The Docker-based local Supabase stack has not been verified.

## Bootstrap an administrator

There is no administrator registration route or user-editable role field.

1. Have the intended administrator register and confirm their email.
2. In the trusted Supabase dashboard, find that exact account under Authentication → Users. Independently verify the owner and copy its UUID. Never trust a UUID supplied through an ordinary profile or user metadata.
3. Open `supabase/bootstrap-admin.sql` in the SQL Editor as project owner. Replace the all-zero UUID with the verified account UUID. The script fails if the UUID is unchanged, missing, or the email is not confirmed.
4. Execute the script. It grants only the additional admin role and is safe to repeat.
5. Refresh `/dashboard`. The navigation now includes **Review applications**; no token-role refresh or new account is needed.

To revoke an administrator assignment, use the trusted SQL Editor and a separately verified user ID:

```sql
delete from public.user_roles
where user_id = 'VERIFIED-UUID'::uuid and role = 'admin';
```

An administrator can also sign in with a name instead of an email address: see [payments and payouts](payments-and-payouts.md#an-administrator-who-signs-in-with-a-name).

Do not expose either operation as a public RPC or web endpoint. Host roles are granted by the application review transaction; do not manually manufacture host rows.

## Fill the catalogue with demo events

`npm run demo:events` prepares 27 events: 11 real films with made-up showtimes, and 16 invented concerts, comedy nights, matches and fairs. On its own the command only shows the plan and saves the posters in `.qa/demo-posters`.

1. In the Supabase dashboard, open Project Settings, API keys, and copy the **secret** key.
2. Create `.env.seed.local` with one line: `SUPABASE_SECRET_KEY=...`. Git and Next.js both ignore this file. Do not put the key in `.env.local`.
3. Run `npm run demo:events -- --write`.
4. Delete `.env.seed.local`.

The script works on the project named in `.env.local`. It creates three host accounts and sends each event through the usual application, approval, review and publication steps. Approving needs an administrator, so it makes a temporary one and deletes it at the end. The hosts' passwords are saved only in `.qa/demo-hosts.json`. Running it again adds whatever is missing and changes nothing else.

Dates count from the day of the first run, and the films play for about three weeks. To start again with new dates, run `npm run demo:events -- --remove` and then `--write`. Removing skips any event that someone has booked. To use a better poster, put a file named after the event, such as `werwulf.jpg`, in `.qa/demo-posters` before writing.

## Fill the site with real events and made-up people

`npm run seed:real` goes further than the demo events above. It prepares 40 real films, concerts, shows and matches with their official posters, six invented organizers, and 40 invented customers with about 280 bookings: a sold-out show with a waitlist, promo codes, refunds, tickets passed on, and five evenings that are over, with check-ins and reviews. On its own the command only shows the plan and sends nothing.

The project needs every migration in `supabase/migrations`, the last one included. If the older demo events are on the site, remove them first with `npm run demo:events -- --remove`.

1. Fill `.env.local` for the project, and create `.env.seed.local` with `SUPABASE_SECRET_KEY=...` as above.
2. Sign in to the Supabase CLI as the owner of the project: `npx supabase@3 login`. The script changes dates with `db query`, because no step of the site can sell a ticket last week.
3. Run `npm run seed:real -- --write`. Supabase takes about 30 sign-ins in five minutes from one address, so the script waits now and then.
4. Run `npm run worker:post-purchase` until it delivers nothing more. That fills the inboxes.
5. Delete `.env.seed.local`.

Everything else goes through the site's own steps, as in a real sale. Running `--write` again adds only what is missing. The passwords are saved only in `.qa/real-accounts.json`; try `tixwix-demo-customer-01@example.com` and `tixwix-demo-host-live@example.com`.

`npm run seed:real -- --remove` deletes the made-up customers with their bookings, the events and the organizers. An event that a real account has booked, or waits for, stays, and so does its organizer.

To swap one event on a site that is already filled, name it. This removes King with its made-up bookings, adds the Harry Potter film, and leaves every other event and account alone:

```
npm run seed:real -- --remove "King"
npm run seed:real -- --write harry-potter-sorcerers-stone
```

`--remove` takes the title on the site and `--write` the key in `scripts/real-events.mjs`. Run both in the folder that has `.qa/real-accounts.json`; without that file the made-up accounts get new passwords. To use another poster, put it in `.qa/real-posters` as `harry-potter-sorcerers-stone.jpg` before writing.

To try it without a Supabase project, start `node tests/support/stand-in.mjs 54391` and point the variables at `http://127.0.0.1:54391`, with the two keys from `tests/support/stand-in-env.mjs`.

## Verify

Stop any existing application server on port 3000 before running either browser suite. Each suite starts its own production server from the build below; run the two browser suites separately.

```powershell
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
npx playwright install chromium
npm run test:e2e
```

- `npm test`: validation, controller authorization, mocked Auth workflows/callbacks, and the actual SQL migration on **PGlite PostgreSQL**. PGlite executes real constraints, grants, RLS, functions, and transactions. Only `auth.users`, `auth.uid()` and SQL roles are scaffolded. It does not exercise Supabase Auth, PostgREST, or genuinely parallel database connections.
- `test:integration`: opt-in **real Supabase Auth/PostgREST** tests. Without the test variables below it reports **skipped**, not passed. Tests create temporary users, exercise authenticated database calls and concurrent submissions/reviews, and delete only those test users. Test accounts are provisioned with the Admin API; this suite does not itself prove the registration email flow.
- `test:e2e`: Chromium at desktop and mobile sizes against the production server. Covers public UI, navigation, unauthenticated protected routes/APIs, callback rejection, and registration input protection. Authenticated checks are in the separate opt-in live suite.
- `test:e2e:live`: opt-in Chromium registration, invalid/valid login, persisted session, logout, host application, administrator approval and resulting host access against the configured development project. It requires immediate sign-in (email confirmation disabled), `TIXWIX_LIVE_AUTH_TESTS=true`, `SUPABASE_TEST_URL`, and a server-only `SUPABASE_TEST_SERVICE_ROLE_KEY`. Temporary accounts are removed after the run. Traces and recordings are disabled so test credentials are not recorded. Never use a production database for this suite.

To run real integration tests, use a **dedicated disposable Supabase project** with the migration applied. Set these variables in the test process (do not commit them):

```text
SUPABASE_TEST_URL
SUPABASE_TEST_PUBLISHABLE_KEY
SUPABASE_TEST_SERVICE_ROLE_KEY
SUPABASE_TEST_ALLOW_USER_CREATION=true
```

The test runner reads process environment variables, not `.env.local`. Keep the privileged test key in local secret storage or CI secrets. If cleanup fails, the test reports temporary user UUIDs for manual removal. No database reset is used.

For the live browser suite, first build the application with `.env.local` pointing to the same development/test project as `SUPABASE_TEST_URL`. Enable immediate sign-in in that project and set the following in the test process:

```text
TIXWIX_LIVE_AUTH_TESTS=true
SUPABASE_TEST_URL
SUPABASE_TEST_SERVICE_ROLE_KEY
```

Then run:

```powershell
npm run test:e2e:live
```

Do not place the privileged test key in `.env.local` or any `NEXT_PUBLIC_*` variable. This suite does not verify email delivery; its registration flow requires email confirmation to be disabled.

### Connected acceptance flow

Use separate browser profiles for the customer and administrator:

1. Register a customer, confirm the email if required, sign in, reload, and check that the session persists. Sign out and confirm protected pages return to sign in. Sign in again.
2. Submit organizer name, email, phone and a description at `/dashboard/host-application`. Verify pending status, stored values, and duplicate submission rejection.
3. Sign in as the bootstrapped admin, filter applications, open the details, and reject with feedback. A rejection without feedback must fail.
4. As the customer, read that feedback, correct the details and resubmit. The old application and review must still be visible.
5. As admin, approve the new application. Retrying the same approval must not create a second review or host role.
6. Refresh the customer's page. Verify approved status, the host navigation item, and access to `/host`. The original account and customer access remain.
7. As a second customer, try the admin JSON endpoints, host endpoint, and another user's records through Supabase. The first two return 403; RLS returns no other-customer rows. Direct role/status/review writes fail independently of the UI.

## Publish on Vercel

The site is live at <https://tixwix-470.vercel.app> since 28 December 2026 (Vercel project `tixwix-470`). The variables below are set there for Production, all seven, and the GitHub variable `APP_URL` too. The steps are for doing it again.

Vercel builds `main` again after every merge. A free Hobby account is enough for a course project.

1. Sign in at [vercel.com/new](https://vercel.com/new) with GitHub and import `rifatpriyo/tixwix-470`. Leave the framework (Next.js), the folder and the build command as they are.
2. Add these variables, all for Production. Only the two that start with `NEXT_PUBLIC_` may be seen by visitors.

   | Name                                   | Value                                                      |
   | -------------------------------------- | ---------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`             | as in `.env.local`                                         |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | as in `.env.local`                                         |
   | `TIXWIX_DEMO_PAYMENTS`                 | `true`, or nobody can pay                                  |
   | `TIXWIX_DEMO_PAYMENT_SECRET`           | at least 32 random bytes                                   |
   | `TIXWIX_PAYMENT_SERVICE_KEY`           | the Supabase secret key                                    |
   | `DEEPSEEK_API_KEY`                     | optional: without it there is no assistant                 |
   | `APP_URL`                              | optional: only for an address other than the project's own |

   Do not add an `APP_URL` with `127.0.0.1`: every sign-in would be refused. The email password, the worker's key and the `SUPABASE_TEST_*` values do not belong on Vercel.

3. Deploy. `vercel.json` sets the region of the functions: Tokyo (`hnd1`), beside the Supabase project (`ap-northeast-1`). Change it there if the database moves. A variable that changes counts only after another deployment.
4. In Supabase, Authentication → URL Configuration: set the Site URL to the public address and add `https://ADDRESS/auth/callback` and `https://ADDRESS/auth/confirm` to the redirect URLs. Keep the local ones.
5. In GitHub, set the repository variable `APP_URL` to the public address. The emails then have a button that leads to the site.
6. On the public address, sign in, book a seat, pay, open the ticket and look at a poster.

A visitor's upload may not be larger than 4.5 MB on Vercel, so posters are limited to 4 MB (`posterLimit` in `src/lib/events.ts`).

The app uses Node.js Route Handlers and standard Next.js deployment. It does not depend on a persistent local filesystem or an in-process session store. Supabase Auth enforces its configured authentication rate limits; application RPCs enforce one pending submission per account.

## Official references

- [Supabase API keys](https://supabase.com/docs/guides/api/api-keys): publishable keys identify the application; user identity and database access policies govern data access.
- [Email and password signup](https://supabase.com/docs/reference/javascript/auth-signup): email confirmation settings determine whether signup creates a session immediately.
- [Server-side user validation](https://supabase.com/docs/reference/javascript/auth-getuser): `getUser()` fetches a user record from the Auth service.
- [Supabase CLI v3 changes](https://supabase.com/changelog/supabase-cli-v3): explicit hosted project targets and migration command changes.
