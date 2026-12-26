// How TixWix sends an email: the account it sends from, and the one design.
// The worker and `npm run email:test` use it. docs/email-notices.md has the rest.
import nodemailer from "nodemailer";

/** The connection to Gmail, or null when the two settings are not there. */
export function mailer(env = process.env) {
  const user = env.TIXWIX_EMAIL_USER?.trim();
  // Google shows an app password in groups of four.
  const pass = env.TIXWIX_EMAIL_PASSWORD?.replace(/\s/g, "");
  if (!user || !pass) return null;
  // Only for tests: a fake server on this computer, in place of Gmail.
  const fake = Number(env.TIXWIX_EMAIL_TEST_PORT);
  const transport = nodemailer.createTransport({
    ...(fake
      ? { host: "127.0.0.1", port: fake, secure: false, ignoreTLS: true }
      : { host: "smtp.gmail.com", port: 465, secure: true }),
    auth: { user, pass },
    // Ten emails must be over well before the database gives them up, after 15 minutes.
    dnsTimeout: 10_000,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return {
    /** Signs in, and sends nothing. */
    check: () => transport.verify(),
    send: (to, email, id) =>
      transport.sendMail({
        from: { name: "TixWix", address: user },
        // As an object, so that an address is never read as a list of them.
        to: { name: "", address: to },
        ...(id && { messageId: `<${id}@notices.tixwix>` }),
        ...email,
      }),
  };
}

/** What may be printed about a failure. A server's own words can hold an
    address, and the log of a public repository is public. */
export const errorCode = (error) =>
  error?.responseCode
    ? `SMTP_${Number(error.responseCode)}`
    : /^[A-Z][A-Z0-9_]{1,30}$/.test(error?.code)
      ? error.code
      : "UNKNOWN";

const escape = (text) =>
  text.replace(
    /[&<>"']/g,
    (sign) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        sign
      ],
  );
const oneLine = (text) => text.replace(/[\s\p{Cc}\u2028\u2029]+/gu, " ").trim();

/** Where the button leads. Null when other people cannot open the site there. */
export function notificationsUrl(site) {
  if (!URL.canParse(site ?? "")) return null;
  const { protocol, hostname, origin } = new URL(site);
  const open =
    protocol === "https:" &&
    /\.[a-z][a-z0-9-]*$/.test(hostname) &&
    !/\.(localhost|local|internal|test|invalid|example)$/.test(hostname);
  return open ? `${origin}/dashboard/notifications` : null;
}

/** A notice as an email. People wrote the event's name and often the message. */
export function noticeEmail({ title, event_title, message }, site) {
  const event = oneLine(event_title ?? "");
  const url = notificationsUrl(site);
  const footer = "TixWix sent this because it is about your account.";
  return {
    subject: oneLine(event ? `${title}: ${event}` : title),
    text: [title, event, message, url && `Your notifications: ${url}`, footer]
      .filter(Boolean)
      .join("\n\n"),
    html: `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f4f4f5;color:#18181b;font-family:Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:520px;margin:0 auto;padding:24px;background:#ffffff;border-radius:8px">
<h1 style="margin:0 0 4px;font-size:22px">${escape(title)}</h1>
${event && `<p style="margin:0 0 16px;font-weight:bold">${escape(event)}</p>`}
<p style="margin:0 0 24px">${escape(message).replace(/\r\n|\r|\n/g, "<br>")}</p>
${url ? `<p style="margin:0 0 24px"><a href="${escape(url)}" style="display:inline-block;padding:12px 20px;background:#18181b;color:#ffffff;border-radius:6px;text-decoration:none">Open your notifications</a></p>` : ""}
<p style="margin:0;font-size:13px;color:#52525b">${footer}</p>
</div></body></html>`,
  };
}
