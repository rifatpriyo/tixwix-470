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
  recordsOnly,
  type Settlement,
  type SettlementList,
} from "@/lib/payouts";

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
  list,
  page = 1,
  more = false,
}: {
  settlements: Settlement[];
  list: SettlementList;
  page?: number;
  more?: boolean;
}) {
  return (
    <>
      <PageHeader title="Settlements">
        Payouts that hosts request after their events. {recordsOnly}
      </PageHeader>
      <Filters
        label="Payouts to show"
        items={(Object.keys(lists) as SettlementList[]).map((name) => ({
          href: href(name),
          label: lists[name].label,
          current: name === list,
        }))}
      />
      {list === "requested" ? (
        <SettlementCases settlements={settlements} />
      ) : (
        settlements.length > 0 && (
          <RecordTable
            label="Decided payouts"
            rows={settlements}
            rowKey={({ id }) => id}
            columns={[
              {
                name: "Host",
                cell: ({ organizer_name, requested_at }) => (
                  <>
                    <span lang={textLang(organizer_name)}>
                      {organizer_name}
                    </span>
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
                cell: ({ state, decided_at, reference, note }) => (
                  <>
                    <PayoutBadge state={state} />
                    <span className="subtle mt-1 block tabular-nums">
                      {dhakaDate(decided_at)}
                    </span>
                    <WrittenText className="mt-1 text-sm">
                      {reference ? `Reference: ${reference}` : (note ?? "")}
                    </WrittenText>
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
