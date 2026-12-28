import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { PayoutBadge } from "@/components/payout-badge";
import { Filters } from "@/components/review-queue";
import { SettlementCases } from "@/components/settlement-cases";
import { figureColumns } from "@/components/screens/earnings-view";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordTable } from "@/components/ui/record-table";
import { WrittenText } from "@/components/written-text";
import { dhakaDate, textLang } from "@/lib/events";
import {
  accountName,
  payoutNumber,
  type Settlement,
  type SettlementList,
  type SettlementSummary,
} from "@/lib/payouts";
import { taka } from "@/lib/reports";
import { testMode } from "@/lib/test-mode";

const lists: Record<SettlementList, { label: string; empty: string }> = {
  requested: { label: "Requested", empty: "Nothing is waiting" },
  decided: { label: "Decided", empty: "Nothing is decided yet" },
};
const href = (list: SettlementList, page = 1) => {
  const query = new URLSearchParams({
    ...(list === "decided" && { list }),
    ...(page > 1 && { page: String(page) }),
  }).toString();
  return `/admin/settlements${query && `?${query}`}`;
};

export function SettlementsView({
  settlements,
  summary = null,
  list,
  page = 1,
  more = false,
}: {
  settlements: Settlement[];
  /** Null on a database that does not add it up. Payouts have no page of their
      own there either. */
  summary?: SettlementSummary | null;
  list: SettlementList;
  page?: number;
  more?: boolean;
}) {
  return (
    <>
      <PageHeader title="Settlements">
        Payouts that hosts request after their events. {testMode.payout}
      </PageHeader>
      {summary && (
        <dl className="mb-8 grid gap-x-8 gap-y-6 rounded-xl border bg-card p-5 sm:p-7 @lg:grid-cols-3">
          {[
            [
              "Waiting to be paid",
              taka(summary.waiting_minor),
              summary.waiting === 1 ? "1 payout" : `${summary.waiting} payouts`,
            ],
            [
              "Paid this month",
              taka(summary.paid_this_month_minor),
              "Since the first of the month",
            ],
            [
              "Platform fees",
              taka(summary.fees_minor),
              "Of all payouts that were paid",
            ],
          ].map(([name, value, about]) => (
            <div key={name} className="min-w-0">
              <dt className="text-sm font-medium">{name}</dt>
              <dd className="mt-1 font-display text-4xl font-bold break-words tabular-nums">
                {value}
              </dd>
              <dd className="subtle mt-1">{about}</dd>
            </div>
          ))}
        </dl>
      )}
      <Filters
        label="Payouts to show"
        items={(Object.keys(lists) as SettlementList[]).map((name) => ({
          href: href(name),
          label: lists[name].label,
          current: name === list,
        }))}
      />
      {list === "requested" ? (
        <SettlementCases
          settlements={settlements}
          statements={summary !== null}
        />
      ) : (
        settlements.length > 0 && (
          <RecordTable
            label="Decided payouts"
            rows={settlements}
            rowKey={({ id }) => id}
            columns={[
              {
                name: "Host",
                cell: ({ id, organizer_name, requested_at }) => (
                  <>
                    <span lang={textLang(organizer_name)}>
                      {organizer_name}
                    </span>
                    {summary && (
                      <Link
                        href={`/admin/settlements/${id}`}
                        className="text-link block w-fit tabular-nums"
                      >
                        {payoutNumber({ id })}
                      </Link>
                    )}
                    <span className="subtle block font-normal tabular-nums">
                      Requested {dhakaDate(requested_at)}
                    </span>
                  </>
                ),
              },
              ...figureColumns.map((column) =>
                column.name === "After fee (BDT)"
                  ? { ...column, name: "Payout (BDT)" }
                  : column,
              ),
              {
                name: "Decision",
                cell: ({ state, decided_at, reference, note, account }) => (
                  <>
                    <PayoutBadge state={state} />
                    <span className="subtle mt-1 block tabular-nums">
                      {dhakaDate(decided_at)}
                    </span>
                    <WrittenText className="mt-1 text-sm">
                      {reference ? `Reference: ${reference}` : (note ?? "")}
                    </WrittenText>
                    {account && reference && (
                      <span className="subtle block wrap-anywhere">
                        {accountName(account)}
                      </span>
                    )}
                  </>
                ),
              },
            ]}
          />
        )
      )}
      {!settlements.length && (
        <EmptyState
          title={page > 1 ? "Nothing on this page" : lists[list].empty}
          description="A host can request a payout once a session with sales is over."
        />
      )}
      <Pages
        label="Settlement pages"
        page={page}
        more={more}
        href={(to) => href(list, to)}
      />
    </>
  );
}
