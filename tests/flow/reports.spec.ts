import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { HostReport } from "../../src/lib/reports";
import { readCsv, sumOf } from "../support/csv";
import { addPromo, apiAs, buy, checkIn, refund, type Person } from "./api";
import { onlyTheStandIn, person, seed } from "./support";

// What a host reads about real sales, refunds and visits: the site itself on the
// real migrations, on an embedded database. Nothing here is Supabase.
test.beforeAll(({ request }) => onlyTheStandIn(request));

/** Three seats and two people standing, ten percent off. One seat is paid back,
    another refund is open, and two people come. */
export async function busyEvent(
  request: Parameters<typeof seed>[0],
  event: Awaited<ReturnType<typeof seed>>,
) {
  const [host, buyer] = await Promise.all(
    ["host", "customer"].map((role) => apiAs(request, person(event, role))),
  );
  await addPromo(host, event.event_id, "OPENING10", 10);
  const bought = await buy(buyer, event.slug, {
    seats: ["A1", "A2", "A3"],
    tickets: 2,
    promo: "OPENING10",
  });
  const seat = (name: string) =>
    bought.tickets.find(({ label }) => label === `Main ${name}`)!;
  const back = await refund(buyer, bought.booking, seat("A1").id);
  const open = await refund(buyer, bought.booking, seat("A2").id, "open");
  const standing = bought.tickets.find((ticket) => !ticket.is_numbered)!;
  for (const { code } of [seat("A3"), standing])
    expect(
      await checkIn(host, event.event_id, bought.session, code),
    ).toMatchObject({ status: "accepted" });
  return { host, buyer, bought, back, open };
}
const readReport = async (host: Person, query = ""): Promise<HostReport> => {
  const { status, text, body } = await host.send(`host/reports${query}`);
  expect(status, text).toBe(200);
  return body.report;
};

test("a report and its file agree about what was sold, paid back and used", async ({
  request,
}) => {
  const event = await seed(request);
  const { host, buyer, bought, back, open } = await busyEvent(request, event);
  // Three seats at 500 and two tickets at 250 are 2000. Ten percent is 200.
  const query = `?event=${event.event_id}`;
  const report = await readReport(host, query);
  expect(report.totals).toEqual({
    sold: 5,
    gross_minor: 200000,
    discount_minor: 20000,
    paid_minor: 180000,
    refunded: 1,
    refunded_minor: back,
    net_minor: 180000 - back,
    attended: 2,
  });
  expect(back).toBe(45000);
  expect(report.open_refunds).toEqual({ tickets: 1, amount_minor: open });
  expect(report.sessions).toHaveLength(2);
  expect(report.sessions!.find(({ id }) => id === bought.session)!.now).toEqual(
    {
      capacity: 29,
      sold: 4,
      held: 0,
      remaining: 25,
      refund_pending: 1,
      attended: 2,
    },
  );

  const file = await host.send(`host/reports/export${query}`);
  expect(file.status).toBe(200);
  expect(file.headers["content-type"]).toBe("text/csv; charset=utf-8");
  expect(file.headers["cache-control"]).toBe("private, no-store");
  expect(file.headers["content-disposition"]).toBe(
    `attachment; filename="tixwix-${report.from}-to-${report.to}.csv"`,
  );
  const rows = readCsv(file.text);
  const { totals } = report;
  const count = (what: string) =>
    rows.filter((row) => row.What === what).length;
  expect([count("Sale"), count("Refund"), count("Check-in")]).toEqual([
    totals.sold,
    totals.refunded,
    totals.attended,
  ]);
  expect(sumOf(rows, "Ticket price (BDT)")).toBe(totals.gross_minor);
  expect(sumOf(rows, "Discount (BDT)")).toBe(totals.discount_minor);
  expect(sumOf(rows, "Amount (BDT)")).toBe(totals.net_minor);

  // Nobody else gets it, and an unknown event looks like somebody else's.
  const admin = await apiAs(request, person(event, "admin"));
  for (const path of ["host/reports", "host/reports/export"]) {
    for (const somebody of [buyer, admin])
      expect((await somebody.send(`${path}${query}`)).status).toBe(403);
    expect((await host.send(`${path}?event=${randomUUID()}`)).status).toBe(404);
    expect((await host.send(`${path}?from=2026-12-01`)).status).toBe(422);
  }
  for (const secret of [buyer.email, bought.booking, bought.tickets[0].id])
    for (const text of [file.text, JSON.stringify(report)])
      expect(text).not.toContain(secret);
});
