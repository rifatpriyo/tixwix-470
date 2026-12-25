import Link from "next/link";
import { ClockIcon, DownloadIcon, PlusIcon } from "@radix-ui/react-icons";
import { LinkPending } from "@/components/link-pending";
import { PageHeader } from "@/components/page-header";
import { ReportChart } from "@/components/report-chart";
import { ReportFilters } from "@/components/report-filters";
import { ScrollStrip } from "@/components/scroll-strip";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { RecordTable } from "@/components/ui/record-table";
import { dhakaDay, dhakaTime, textLang } from "@/lib/events";
import {
  amount,
  count,
  exportLimit,
  longestPeriod,
  periodName,
  readyPeriods,
  reportHref,
  rowCount,
  taka,
  tickets,
  type Figures,
  type HostReport,
} from "@/lib/reports";
import { cn } from "@/lib/utils";

const about = "What was sold, what went back and who came.";

/** A database without the migration. */
export function ReportsNotReady() {
  return (
    <>
      <PageHeader title="Reports" />
      <EmptyState
        icon={<ClockIcon />}
        title="Reports are not ready on this site yet"
        description="They need a change to the database that has not been made here. Your events and sales are not affected."
      >
        <Link href="/host" className={buttonVariants({ variant: "outline" })}>
          Back to your events
        </Link>
      </EmptyState>
    </>
  );
}

function Totals({ totals, open }: { totals: Figures; open: string | null }) {
  const figures: [name: string, value: string, more?: string][] = [
    ["Tickets sold", count(totals.sold)],
    [
      "Net sales",
      taka(totals.net_minor),
      `Ticket prices ${taka(totals.gross_minor)}, less discounts ${taka(totals.discount_minor)}, less refunds ${taka(totals.refunded_minor)}`,
    ],
    ["Refunded", taka(totals.refunded_minor), tickets(totals.refunded)],
    ["Came in", count(totals.attended), "Used at the door, and not refunded"],
  ];
  return (
    <>
      <dl className="mt-5 grid gap-x-8 gap-y-6 border-y py-6 @lg:grid-cols-2 @4xl:grid-cols-[1fr_1.7fr_1.2fr_1fr]">
        {figures.map(([name, value, more]) => (
          <div key={name} className="min-w-0">
            <dt className="text-sm font-medium">{name}</dt>
            <dd className="mt-1 text-3xl font-semibold break-words">{value}</dd>
            {more && <dd className="subtle mt-1">{more}</dd>}
          </div>
        ))}
      </dl>
      {open && (
        <Notice tone="warning" className="mt-4">
          <p>{open}</p>
        </Notice>
      )}
    </>
  );
}

type Session = NonNullable<HostReport["sessions"]>[number];
function SessionNow({ session }: { session: Session }) {
  const { capacity, sold, held, remaining, refund_pending, attended } =
    session.now;
  const canceled = !!session.canceled_at;
  const parts = [
    ["Sold", sold, "fill-sold"],
    ["Held", held, "fill-held"],
    // Nothing is for sale at a session that will not take place.
    ...(canceled ? [] : [["Left", remaining, "fill-left"] as const]),
  ] as const;
  return (
    <li className="py-5">
      <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg">
        {dhakaDay(session.starts_at)}, {dhakaTime(session.starts_at)}
        {canceled && <Badge variant="destructive">Canceled</Badge>}
      </h3>
      {!canceled && capacity > 0 && (
        <div
          aria-hidden
          className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-md border border-input bg-background"
        >
          {parts.map(
            ([name, number, fill]) =>
              number > 0 && (
                <span
                  key={name}
                  className={cn("min-w-1 basis-0", fill)}
                  style={{ flexGrow: number }}
                />
              ),
          )}
        </div>
      )}
      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2 text-sm">
        {parts.map(([name, number, fill]) => (
          <div key={name} className="flex items-center gap-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden
                className={cn("size-3 rounded-[3px] border border-input", fill)}
              />
              {name}
            </dt>
            <dd className="font-semibold tabular-nums">
              {count(number)}
              {name === "Sold" && refund_pending > 0 && (
                <span className="font-normal">
                  {" "}
                  ({count(refund_pending)} waiting for a refund)
                </span>
              )}
            </dd>
          </div>
        ))}
        {[["Capacity", capacity] as const, ["Came in", attended] as const].map(
          ([name, number]) => (
            <div key={name} className="flex gap-2">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="font-semibold tabular-nums">{count(number)}</dd>
            </div>
          ),
        )}
      </dl>
    </li>
  );
}

type Part = Figures & { id: string; name: string };
const numbers: { name: string; of: (part: Figures) => string }[] = [
  { name: "Tickets sold", of: ({ sold }) => count(sold) },
  { name: "Paid (BDT)", of: ({ paid_minor }) => amount(paid_minor) },
  {
    name: "Refunded (BDT)",
    of: ({ refunded_minor }) => amount(refunded_minor),
  },
  { name: "Net sales (BDT)", of: ({ net_minor }) => amount(net_minor) },
  { name: "Came in", of: ({ attended }) => count(attended) },
];

/** A report as the host reads it. Every number comes from the database; nothing
    is counted here. */
export function ReportView({
  report,
  today,
  corrected = false,
  path = "/host/reports",
}: {
  report: HostReport;
  /** The Dhaka day, decided once on the server. */
  today: string;
  /** The address had dates that do not work. */
  corrected?: boolean;
  path?: string;
}) {
  const { event_id, session_id, from, to, totals, open_refunds } = report;
  if (!report.choices.length)
    return (
      <>
        <PageHeader title="Reports">{about}</PageHeader>
        <EmptyState
          icon={<PlusIcon />}
          title="You have no published event yet"
          description="A report begins with your first ticket sale. Create an event, submit it, and sell tickets once an administrator has approved it."
        >
          <Link href="/host/events/new" className={buttonVariants()}>
            Create event
          </Link>
        </EmptyState>
      </>
    );
  const period = { from, to };
  const event = report.choices.find(({ id }) => id === event_id);
  const session = event?.sessions?.find(({ id }) => id === session_id);
  const ready = readyPeriods(today);
  const current = ready.find((one) => one.from === from && one.to === to);
  const rows = rowCount(totals);
  const title = event ? event.title || "Untitled draft" : "All events";
  const open = open_refunds.tickets
    ? `Right now, ${tickets(open_refunds.tickets)} ${open_refunds.tickets === 1 ? "waits" : "wait"} for a refund. ${taka(open_refunds.amount_minor)} may still go back and is not in “Refunded” yet.`
    : null;
  const parts: Part[] = report.categories
    ? report.categories
    : (report.events ?? []).map(({ title, ...one }) => ({
        ...one,
        name: title,
      }));
  return (
    <>
      <PageHeader
        title="Reports"
        back={
          event
            ? { href: reportHref(period, path), label: "Report on all events" }
            : undefined
        }
        actions={
          event && (
            <Link
              href={`/host/events/${event.id}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Open event
            </Link>
          )
        }
      >
        {about}
      </PageHeader>
      {corrected && (
        <Notice tone="warning" className="mb-5">
          <p>
            The dates in this address do not work, so this is the last 30 days.
            A report covers at most {longestPeriod} days.
          </p>
        </Notice>
      )}
      <nav aria-label="Periods" className="-mx-4 mb-4 sm:-mx-8 lg:-mx-1">
        <ScrollStrip
          current={current?.name}
          // The space keeps the outline of a link whole.
          className="px-4 py-1 sm:px-8 lg:px-1"
        >
          <ul className="flex gap-2">
            {ready.map((one) => (
              <li key={one.name} className="shrink-0">
                <Link
                  href={reportHref(
                    { event: event_id, session: session_id, ...one },
                    path,
                  )}
                  scroll={false}
                  aria-current={one === current ? "true" : undefined}
                  className="flex min-h-11 items-center rounded-full border border-input px-4 text-sm font-medium transition-colors hover:bg-accent aria-[current]:border-primary aria-[current]:bg-secondary aria-[current]:font-semibold aria-[current]:text-primary"
                >
                  {one.name}
                  <LinkPending />
                </Link>
              </li>
            ))}
          </ul>
        </ScrollStrip>
      </nav>
      <ReportFilters path={path} shown={report} />

      <section aria-labelledby="numbers" className="mt-10">
        <h2
          id="numbers"
          aria-live="polite"
          className="text-2xl break-words @lg:text-3xl"
        >
          <span lang={textLang(title)}>{title}</span>
          {session &&
            `, ${dhakaDay(session.starts_at)} at ${dhakaTime(session.starts_at)}`}
          , {periodName(period)}
        </h2>
        <p className="subtle mt-1">
          Confirmed bookings only. Days are calendar days in Dhaka, and a refund
          counts on the day it was paid.
        </p>
        {rows ? (
          <Totals totals={totals} open={open} />
        ) : (
          <>
            <EmptyState
              icon={<ClockIcon />}
              heading="h3"
              title="Nothing in this period"
              description="No ticket was sold, refunded or used at the door on these days. Try a longer period."
              className="mt-5"
            />
            {open && (
              <Notice tone="warning" className="mt-4">
                <p>{open}</p>
              </Notice>
            )}
          </>
        )}
      </section>

      {rows > 0 && <ReportChart report={report} />}

      {report.sessions && report.sessions.length > 0 && (
        <section aria-labelledby="now" className="mt-12">
          <h2 id="now" className="text-2xl">
            Right now
          </h2>
          <p className="subtle mt-1">
            Counted at {dhakaTime(report.generated_at)} (Asia/Dhaka), whatever
            the period above. Held tickets are in bookings that are not paid
            yet.
          </p>
          <ul className="mt-3 divide-y border-y">
            {report.sessions.map((one) => (
              <SessionNow key={one.id} session={one} />
            ))}
          </ul>
        </section>
      )}

      {rows > 0 && (
        <section aria-labelledby="parts" className="mt-12">
          <h2 id="parts" className="mb-4 text-2xl">
            {event ? "By ticket type" : "By event"}
          </h2>
          <RecordTable<Part>
            label={event ? "By ticket type" : "By event"}
            rows={parts}
            rowKey={({ id }) => id}
            total={{ ...totals, id: "", name: "" }}
            columns={[
              {
                name: event ? "Ticket type" : "Event",
                cell: ({ id, name }) =>
                  !id ? (
                    event ? (
                      "All ticket types"
                    ) : (
                      "All events"
                    )
                  ) : event ? (
                    <span lang={textLang(name)}>{name}</span>
                  ) : (
                    <Link
                      href={reportHref({ event: id, ...period }, path)}
                      lang={textLang(name)}
                      className="text-link"
                    >
                      {name || "Untitled draft"}
                    </Link>
                  ),
              },
              ...numbers.map(({ name, of }) => ({ name, end: true, cell: of })),
            ]}
          />
        </section>
      )}

      {rows > 0 && (
        <section aria-labelledby="file" className="mt-12 border-t pt-6">
          <h2 id="file" className="text-2xl">
            The same numbers in a spreadsheet
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {rows > exportLimit
              ? `This report has ${count(rows)} lines, and a file holds at most ${count(exportLimit)}. Choose a shorter period to export.`
              : `One line for each ticket sold, refunded or used: ${count(rows)} in all. The column “Amount (BDT)” adds up to net sales. It names no customers.`}
          </p>
          {rows <= exportLimit && (
            <a
              href={reportHref(
                { event: event_id, session: session_id, ...period },
                "/api/host/reports/export",
              )}
              download
              className={buttonVariants({
                className: "mt-4 max-sm:w-full",
              })}
            >
              <DownloadIcon aria-hidden />
              Download CSV
            </a>
          )}
        </section>
      )}
    </>
  );
}
