// Sends one test email, to check the settings.
//   npm run email:test -- someone@gmail.com
import { errorCode, mailer, noticeEmail } from "./notice-email.mjs";

const [to, ...more] = process.argv.slice(2);
if (more.length || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to ?? "")) {
  console.error("Name one address: npm run email:test -- someone@gmail.com");
  process.exit(1);
}
const mail = mailer();
if (!mail) {
  console.error(
    "Set TIXWIX_EMAIL_USER and TIXWIX_EMAIL_PASSWORD in .env.local first.",
  );
  process.exit(1);
}
try {
  await mail.send(
    to,
    noticeEmail(
      {
        title: "TixWix test email",
        message: "The email settings work. Nothing else happened.",
      },
      process.env.APP_URL,
    ),
  );
  console.log("The test email was sent.");
} catch (error) {
  console.error(
    `The test email was not sent (${errorCode(error)}). docs/email-notices.md says what to do.`,
  );
  process.exitCode = 1;
}
