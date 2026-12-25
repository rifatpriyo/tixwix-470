import Link from "next/link";
import { ClockIcon } from "@radix-ui/react-icons";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { PayoutBadge } from "@/components/payout-badge";
import { RequestPayout } from "@/components/request-payout";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { RecordTable } from "@/components/ui/record-table";
import { WrittenText } from "@/components/written-text";
import { dhakaDate } from "@/lib/events";
import {
  recordsOnly,
  type EarningFigures,
  type EarningPart,
  type Earnings,
} from "@/lib/payouts";
import { amount, taka } from "@/lib/reports";

/** A database without the migration. */
export function PayoutsNotReady({
  title,
  back,
}: {
  title: string;
  back: { href: string; label: string };
}) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        icon={<ClockIcon />}
        title="Payouts are not ready on this site yet"
        description="They need a change to the database that has not been made here. Events and sales are not affected."
      >
        <Link
          href={back.href}
          className={buttonVariants({ variant: "outline" })}
        >
          {back.label}
        </Link>
      </EmptyState>
    </>
  );
}

const places: [part: EarningPart, name: string, about: string][] = [
  ["payable", "Can be paid now", "The session is over"],
  ["waiting", "Still waiting", "Session not over, or refund in progress"],
  ["canceled", "Canceled sessions", "Goes back to the buyers, not to you"],
  ["requested", "Requested", "An administrator decides"],
  ["approved", "Paid out", "Approved payouts"],
];
type Row = EarningFigures & { name: string; about?: string };
const money: { name: string; of: (row: EarningFigures) => string }[] = [
  { name: "Sales (BDT)", of: ({ sales_minor }) => amount(sales_minor) },
  { name: "Refunds (BDT)", of: ({ refunds_minor }) => amount(refunds_minor) },
  { name: "Platform fee (BDT)", of: ({ fee_minor }) => amount(fee_minor) },
  { name: "After fee (BDT)", of: ({ amount_minor }) => amount(amount_minor) },
];
export const figureColumns = money.map(({ name, of }) => ({
  name,
  end: true,
  cell: of,
}));

/** What a host has earned. Every number comes from the database. */
export function EarningsView({
  earnings,
  page = 1,
  more = false,
}: {
  earnings: Earnings;
  page?: number;
  more?: boolean;
}) {
  const { totals, parts, payouts, fee_percent } = earnings;
  const due = parts.payable.amount_minor;
  const figures: [name: string, value: string, more?: string][] = [
    ["Sales", taka(totals.sales_minor), "What buyers paid, after discounts"],
    ["Refunds", taka(totals.refunds_minor), "What went back to buyers"],
    [
      "Platform fee",
      taka(totals.fee_minor),
      `${fee_percent}% of sales minus refunds`,
    ],
  ];
  return (
    <>
      <PageHeader title="Earnings">
        What your ticket sales come to, and what can be paid to you.{" "}
        {recordsOnly}
      </PageHeader>
      <dl className="grid gap-x-8 gap-y-6 border-y py-6 @lg:grid-cols-3">
        {figures.map(([name, value, about]) => (
          <div key={name} className="min-w-0">
            <dt className="text-sm font-medium">{name}</dt>
            <dd className="mt-1 text-3xl font-semibold break-words">{value}</dd>
            <dd className="subtle mt-1">{about}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-10 grid gap-8 @2xl:grid-cols-2">
        <section aria-labelledby="payable">
          <h2 id="payable" className="text-2xl">
            Can be paid now
          </h2>
          <p className="mt-1 text-3xl font-semibold break-words">{taka(due)}</p>
          <p className="subtle mt-1 max-w-prose">
            After the fee, from sessions that are over.
          </p>
          {due < 0 && (
            <Notice className="mt-3">
              Refunds came after a payout, so this is below zero. It comes off
              what you earn next.
            </Notice>
          )}
          <RequestPayout amount={due} />
        </section>
        <section aria-labelledby="waiting">
          <h2 id="waiting" className="text-2xl">
            Still waiting
          </h2>
          <p className="mt-1 text-3xl font-semibold break-words">
            {taka(parts.waiting.amount_minor)}
          </p>
          <p className="subtle mt-1 max-w-prose">
            After the fee, from sessions that are not over yet and tickets with
            a refund in progress.
          </p>
        </section>
      </div>
      <section aria-labelledby="places" className="mt-12">
        <h2 id="places" className="mb-4 text-2xl">
          Where the money is
        </h2>
        <RecordTable<Row>
          label="Where the money is"
          rows={places
            // Most hosts have never canceled a session with sales.
            .filter(
              ([part]) =>
                part !== "canceled" ||
                parts.canceled.sales_minor ||
                parts.canceled.refunds_minor,
            )
            .map(([part, name, about]) => ({ ...parts[part], name, about }))}
          rowKey={({ name }) => name}
          total={{ ...totals, name: "All sales" }}
          columns={[
            {
              name: "Part",
              cell: ({ name, about }) => (
                <>
                  {name}
                  {about && (
                    <span className="subtle block font-normal">{about}</span>
                  )}
                </>
              ),
            },
            ...figureColumns,
          ]}
        />
      </section>
      <section aria-labelledby="payouts" className="mt-12">
        <h2 id="payouts" className="mb-4 text-2xl">
          Your payouts
        </h2>
        {payouts.length ? (
          <RecordTable
            label="Your payouts"
            rows={payouts}
            rowKey={({ id }) => id}
            columns={[
              {
                name: "Requested (Asia/Dhaka)",
                cell: ({ requested_at }) => (
                  <span className="tabular-nums">
                    {dhakaDate(requested_at)}
                  </span>
                ),
              },
              ...figureColumns,
              {
                name: "State",
                cell: ({ state, reference, note, decided_at }) => (
                  <>
                    <PayoutBadge state={state} />
                    {decided_at && (
                      <span className="subtle mt-1 block tabular-nums">
                        {dhakaDate(decided_at)}
                      </span>
                    )}
                    {(reference ?? note) && (
                      <WrittenText className="mt-1 text-sm">
                        {reference ? `Reference: ${reference}` : note!}
                      </WrittenText>
                    )}
                  </>
                ),
              },
            ]}
          />
        ) : (
          <EmptyState
            className="py-8"
            heading="h3"
            title={page > 1 ? "Nothing on this page" : "No payouts yet"}
            description="A payout you request is listed here with its decision."
          />
        )}
        <Pages
          label="Payout pages"
          page={page}
          more={more}
          href={(to) => `/host/earnings?page=${to}`}
        />
      </section>
    </>
  );
}
