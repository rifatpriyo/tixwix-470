import { addDays, dhakaCalendarDay } from "@/lib/catalogue";
import { readReportAddress } from "@/lib/report-schemas";
import {
  usualPeriod,
  type Figures,
  type HostReport,
  type Period,
} from "@/lib/reports";
import { labEvents, labId } from "./fixtures";

type Key = { day: string; event: string; category: string; session: string };
type Entry = Key & Figures;
const none: Figures = {
  sold: 0,
  gross_minor: 0,
  discount_minor: 0,
  paid_minor: 0,
  refunded: 0,
  refunded_minor: 0,
  net_minor: 0,
  attended: 0,
};
const names = Object.keys(none) as (keyof Figures)[];
const sum = (entries: Figures[]) =>
  Object.fromEntries(
    names.map((name) => [
      name,
      entries.reduce((total, entry) => total + entry[name], 0),
    ]),
  ) as Figures;
/** The figures of every value of one key, in the order in which they come. */
const by = (entries: Entry[], key: keyof Key) =>
  [...Map.groupBy(entries, (entry) => entry[key])].map(
    ([value, group]) => [value, sum(group)] as const,
  );

export type LabReport =
  "usual" | "canceled" | "below" | "year" | "empty" | "none";

/** A report that adds up, because all of it is summed from the same entries, as
    the database does it. The filters work: `params` is the address. */
export function labReport(
  kind: LabReport,
  params: Record<string, string | undefined>,
) {
  const today = dhakaCalendarDay(Date.now());
  const address = readReportAddress(params);
  const query = address?.query;
  const period: Period =
    query?.from && query.to
      ? { from: query.from, to: query.to }
      : kind === "year"
        ? { from: addDays(today, -364), to: today }
        : usualPeriod(today);
  // The third event has a very long title here.
  const events = labEvents()
    .slice(0, 6)
    .map((event, index) => ({
      ...event,
      title:
        index === 2
          ? `${event.title}: the director’s cut with live music, a conversation afterwards and Donaudampfschifffahrtsgesellschaft`
          : event.title,
    }));
  const event = events.find(({ id }) => id === query?.event);
  const session = event?.sessions.find(({ id }) => id === query?.session);

  const entries: Entry[] = [];
  const add = (key: Key, figures: Partial<Figures>) => {
    const one = { ...none, ...figures };
    one.paid_minor = one.gross_minor - one.discount_minor;
    one.net_minor = one.paid_minor - one.refunded_minor;
    entries.push({ ...key, ...one });
  };
  events.forEach((one, e) =>
    one.sessions.forEach((showing, s) =>
      one.tickets.forEach((ticket, t) => {
        for (let ago = 0; ago < 366; ago++) {
          const key = {
            day: addDays(today, -ago),
            event: one.id,
            category: ticket.id!,
            session: showing.id,
          };
          // About half of it, so that the sum below stays above zero.
          if (kind === "year" && Math.floor(ago / 2) % 2) continue;
          const roll = (ago * 7 + e * 5 + s * 11 + t * 3) % 13;
          const price = ticket.price_minor!;
          const sold = roll < 4 && ago > 1 ? roll + 1 : 0;
          if (sold)
            add(key, {
              sold,
              gross_minor: sold * price,
              // A tenth off, which does not come out even.
              discount_minor: roll === 2 ? Math.floor((sold * price) / 30) : 0,
            });
          if (roll === 7 && ago % 3 === 0)
            add(key, { refunded: 1, refunded_minor: price });
          if (roll === 9 && ago % 2) add(key, { attended: 2 + roll });
        }
      }),
    ),
  );
  if (kind === "year")
    // The whole year comes to BDT 1,234,567.50 when nothing else is chosen.
    entries.push({
      ...entries[0],
      ...none,
      sold: 1,
      ...(() => {
        const left =
          123_456_750 -
          sum(entries.filter(({ day }) => day > addDays(today, -365)))
            .net_minor;
        return { gross_minor: left, paid_minor: left, net_minor: left };
      })(),
      day: addDays(today, -40),
    });
  if (kind === "below")
    // Sold last month, and paid back in this one.
    events[0].sessions.forEach((showing, index) =>
      add(
        {
          day: addDays(today, -3 - index),
          event: events[0].id,
          category: events[0].tickets[0].id!,
          session: showing.id,
        },
        { refunded: 96, refunded_minor: 96 * 120_000 },
      ),
    );
  const shown = entries
    .filter(
      (one) =>
        kind !== "empty" &&
        one.day >= period.from &&
        one.day <= period.to &&
        (!event || one.event === event.id) &&
        (!session || one.session === session.id),
    )
    .toSorted((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));

  const report: HostReport = {
    event_id: event?.id ?? null,
    session_id: session?.id ?? null,
    ...period,
    generated_at: new Date().toISOString(),
    totals: sum(shown),
    days: by(shown, "day").map(([day, figures]) => ({ day, ...figures })),
    events: event
      ? null
      : by(shown, "event").map(([id, figures]) => ({
          id,
          title: events.find((one) => one.id === id)!.title,
          ...figures,
        })),
    categories: event
      ? by(shown, "category").map(([id, figures]) => ({
          id,
          name: event.tickets.find((one) => one.id === id)!.name,
          ...figures,
        }))
      : null,
    sessions: event
      ? event.sessions
          .filter((one) => !session || one === session)
          .map(({ id, starts_at, canceled_at }, index) => {
            // A canceled session keeps what was sold until it is paid back.
            const [sold, held] = [
              [131, 6],
              [58, 0],
              [12, 0],
            ][index] ?? [0, 0];
            const capacity = event.tickets.reduce(
              (all, one) => all + one.capacity!,
              0,
            );
            return {
              id,
              starts_at: starts_at!,
              canceled_at: canceled_at ?? null,
              now: {
                capacity,
                sold,
                held,
                remaining: capacity - sold - held,
                refund_pending: kind === "canceled" ? [1, 0, 12][index] : 0,
                attended: index ? 0 : 104,
              },
            };
          })
      : null,
    open_refunds:
      kind === "canceled"
        ? { tickets: 13, amount_minor: 1_199_950 }
        : { tickets: 0, amount_minor: 0 },
    choices:
      kind === "none"
        ? []
        : events.map((one) => ({
            id: one.id,
            title: one.title,
            sessions:
              one === event
                ? one.sessions.map((showing) => ({
                    id: showing.id,
                    starts_at: showing.starts_at!,
                    canceled_at: showing.canceled_at ?? null,
                  }))
                : null,
          })),
  };
  return { report, today, corrected: address?.corrected };
}
/** The event with two ticket types and three sessions, one of them canceled. */
export const labReportEvent = labId(1, 0);
