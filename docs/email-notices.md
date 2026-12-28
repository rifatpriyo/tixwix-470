# Notices by email (F16)

> The system shall send confirmations, reminders, change notices, refund updates, and waitlist offers with delivery and retry records. A repeated trigger does not duplicate a confirmation; canceled events stop ordinary attendance reminders.

Every notice that reaches the inbox on the site also goes out by email, from a Gmail account. It uses the package `nodemailer` and needs the migration `supabase/migrations/20270102090000_notice_emails.sql`, which was applied to the hosted project on 27 December 2026.

## What it does

- **One email for each notice.** When a notice arrives in the inbox, the database adds one row to `private.notice_emails`, with the notice's id as its key. A repeated trigger or a dropped reminder never gets that far. Notices from before the migration get no email.
- **Who sends.** `npm run worker:post-purchase` makes the waitlist offers and fills the inboxes as before, and then sends up to 50 emails. GitHub runs it every 5 minutes (`.github/workflows/notices.yml`).
- **What is in it.** The notice's title, the event's name, the message and a button to the notifications page. The button is left out while `APP_URL` is not a public https address. There is no ticket code and no price.
- **What is skipped**, with the reason in `error_code`: `UNCONFIRMED` accounts, `MADE_UP` addresses (`tixwix-demo-…`, `example.com` and the like), notices that are `TOO_OLD` (24 hours after they were due) and those that are `NOT_CURRENT` any more.
- **When it fails** it is tried again after 1, 5, 30 and 120 minutes, and then marked as failed. An email whose worker stopped in the middle is failed after 15 minutes (`WORKER_STOPPED`) and not sent again, because it may have arrived. Administrators see failed emails under "Refunds and notifications", without an address.
- **At most 400 in 24 hours**, counting every attempt, because Gmail allows 500. The others wait.
- The worker prints counts and error codes only. The log of a public repository is public.

Without the two email settings, or on a database without the migration, the worker does what it did before and says that email is off. The two pages then look as before.

Somebody without an account, and a guest who is only invited, gets no email. The host or the sender shares the link, and the pages say so.

## Before real customers use it

- **Turn on "Confirm email"** in the Auth settings of Supabase. While it is off, every new account counts as confirmed, also one with somebody else's address, and that person would get the emails.
- A waitlist offer lasts 60 minutes on the hosted project (`offer_minutes` in `private.post_purchase_settings`). A new project starts with 10, which is too short for an email.
- GitHub can start a scheduled run late, and switches the schedule of a public repository off after 60 days without activity there.

## What was tested

| What                                                                                    | How                                                                    |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| One email per notice, canceled events, skipping, retries, the daily limit, who may call | `tests/database/notice-emails.test.ts`, 6 tests on embedded PostgreSQL |
| Four workers at once                                                                    | 1 check in `tests/native/post-purchase.mjs`, on real PostgreSQL        |
| The worker with and without the settings: one email, its subject and text               | `tests/flow/emails.spec.ts`, 1 test with a fake mail server            |
| A database without the migration                                                        | `npm run test:flow:older`                                              |

On 27 December 2026 lint, type check and build passed, and so did `npm test` (632), `test:postgres` (68 checks), `test:e2e` (61, and 1 skipped), `test:flow` (49), `test:flow:older` (1) and the lab tests of the changed screens (186).

**With the real Gmail account,** on `npm run demo:local` the same day: the test email was sent. An account with the sending address then bought a ticket, and the worker ran twice. The first run sent one confirmation and the second none. The 38 notices of made-up accounts were skipped. Gmail accepted both emails.

**With the hosted project,** on 27 and 28 December 2026: a test account bought a ticket, and one confirmation reached the inbox, not spam. A second run of the worker sent nothing. On 28 December the booking was made on the live site and the worker was started by hand on GitHub; the button in the email leads to the notifications on the live site.

**The schedule on GitHub** works, but far less often than every 5 minutes: between 27 December 12:09 and 28 December 09:42 (UTC) it ran five times, 4 to 8 hours apart. For a demo, start it by hand with `gh workflow run notices.yml`.

**Not tested:** many emails at once.

## Settings

| Name                                                    | Where                                                                               |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `TIXWIX_EMAIL_USER`, `TIXWIX_EMAIL_PASSWORD`            | `.env.local`, and the secrets of the repository                                     |
| `NEXT_PUBLIC_SUPABASE_URL`, `TIXWIX_WORKER_SERVICE_KEY` | the same                                                                            |
| `TIXWIX_NOTICES`                                        | a variable of the repository: `on` or `off`                                         |
| `APP_URL`                                               | `.env.local`; a variable of the repository when the site has a public https address |

**Change the app password:** sign in to the sending account, make a new one at <https://myaccount.google.com/apppasswords> and delete the old one there. Put it into `.env.local`, and run `gh secret set TIXWIX_EMAIL_PASSWORD`, which asks for it. Then check it with `npm run email:test -- someone@gmail.com`. `EAUTH` or `SMTP_535` means that Google refused the password. A new password for the Google account itself also ends its app passwords.

**Switch the schedule on and off:**

```sh
gh variable set TIXWIX_NOTICES --body on
gh variable set TIXWIX_NOTICES --body off
gh workflow run notices.yml   # one run now
```

While it is off, nothing reaches the inboxes either, unless somebody runs `npm run worker:post-purchase`.

**Add the address of the site** once it has one: `gh variable set APP_URL --body https://…`
