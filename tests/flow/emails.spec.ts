import { expect, test } from "@playwright/test";
import { fakeSmtp } from "../support/fake-smtp.mjs";
import { apiAs, buy, deliverNotices } from "./api";
import { onlyTheStandIn, person, seed, standIn } from "./support";
import { runWorker } from "./worker";

// F16, docs/email-notices.md. Every other account here has a made-up address, so
// the worker sends only what this buyer gets.
test.beforeAll(({ request }) => onlyTheStandIn(request));
const site = "https://tickets.tixwix-check.org";

test("sends a notice by email once, and works as before without the settings", async ({
  request,
}) => {
  const event = await seed(request);
  const customer = person(event, "customer");
  const address = `buyer-${event.event_id}@people.tixwix`;
  const title = "Rahim & <b>Sons</b>";
  await request.post(`${standIn}/stand-in/sql`, {
    data: {
      sql: `update auth.users set email='${address}' where id='${customer.id}';
        update public.events set title='${title}' where id='${event.event_id}'`,
    },
  });
  const buyer = await apiAs(request, customer);
  const { tickets } = await buy(buyer, event.slug, { seats: ["A1"] });
  await deliverNotices(request);

  const off = await runWorker(site);
  expect(off).toMatchObject({ status: 0 });
  expect(off.output).toMatch(/run_waitlist_sweep \d+\s+deliver_notices \{/);
  expect(off.output).toContain("Email is off");

  const server = await fakeSmtp();
  try {
    for (let run = 0; run < 2; run++) {
      const { status, output } = await runWorker(site, server.port);
      expect(status, output).toBe(0);
      expect(output).toContain(`sent: ${run ? 0 : 1}`);
      expect(output).not.toContain("@");
    }
  } finally {
    await server.close();
  }
  expect(server.emails).toHaveLength(1);
  const [{ to, source }] = server.emails;
  expect(to).toEqual([address]);
  const readable = source
    .replace(/=\r\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_: string, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
  expect(readable.replace(/\r\n /g, " ")).toContain(
    `Subject: Purchase confirmed: ${title}\r\n`,
  );
  expect(readable).toContain(`Your tickets for ${title} are ready.`);
  expect(readable).toContain(
    "Your tickets for Rahim &amp; &lt;b&gt;Sons&lt;/b&gt; are ready.",
  );
  expect(readable).toContain(`href="${site}/dashboard/notifications"`);
  expect(source).not.toContain(tickets[0].code);
});
