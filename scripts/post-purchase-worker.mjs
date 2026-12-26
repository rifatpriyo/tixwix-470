import { createClient } from "@supabase/supabase-js";
import { errorCode, mailer, noticeEmail } from "./notice-email.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.TIXWIX_WORKER_SERVICE_KEY;
if (!url || !key) {
  throw new Error(
    "Set NEXT_PUBLIC_SUPABASE_URL and TIXWIX_WORKER_SERVICE_KEY to the same authorized environment.",
  );
}
const db = createClient(url, key, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

for (const name of ["run_waitlist_sweep", "deliver_notices"]) {
  const { data, error } = await db.rpc(name, { p_limit: 50 });
  if (error)
    throw new Error(
      `${name} failed (${error.code || "database unavailable"}).`,
    );
  console.log(name, data);
}

// F16: the same notices by email. docs/email-notices.md
const mail = mailer();
const taken = (limit) => db.rpc("claim_notice_emails", { p_limit: limit });
if (!mail) {
  console.log(
    "Email is off: TIXWIX_EMAIL_USER and TIXWIX_EMAIL_PASSWORD are not set.",
  );
} else {
  // Takes nothing yet: it only shows whether the database knows about emails.
  const { error } = await taken(0);
  if (error?.code === "PGRST202")
    console.log(
      "Email is off: the database does not have 20270102090000_notice_emails.sql.",
    );
  else await sendEmails();
}

async function sendEmails() {
  const count = { sent: 0, retried: 0, failed: 0, unrecorded: 0 };
  const codes = {};
  try {
    // With a wrong password every email would use up one of its attempts.
    await mail.check();
  } catch (error) {
    console.error(`No email was sent: ${errorCode(error)}.`);
    process.exitCode = 1;
    return;
  }
  // Ten at a time, so that none waits here for the 15 minutes after which the
  // database gives an email up.
  for (let round = 0; round < 5; round++) {
    const { data, error } = await taken(10);
    if (error) {
      console.error(
        `claim_notice_emails failed (${error.code || "database unavailable"}).`,
      );
      process.exitCode = 1;
      break;
    }
    for (const { id, to, ...notice } of data) {
      let failure = null;
      try {
        await mail.send(to, noticeEmail(notice, process.env.APP_URL), id);
      } catch (reason) {
        failure = errorCode(reason);
        codes[failure] = (codes[failure] ?? 0) + 1;
      }
      const { data: state, error } = await db.rpc("finish_notice_email", {
        p_id: id,
        p_error: failure,
      });
      // The database gives it up after 15 minutes, and it is never sent twice.
      if (error || !state) count.unrecorded++;
      else count[state === "queued" ? "retried" : state]++;
    }
    if (data.length < 10) break;
  }
  console.log("emails", count, codes);
  if (count.unrecorded) process.exitCode = 1;
}
