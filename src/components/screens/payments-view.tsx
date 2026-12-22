import { CheckCircledIcon } from "@radix-ui/react-icons";
import { PageHeader } from "@/components/page-header";
import { Pages } from "@/components/pages";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordTable } from "@/components/ui/record-table";
import {
  reconciliationMessages,
  type ReconciliationEntry,
} from "@/lib/checkout";
import { bdt, dhakaDate, textLang } from "@/lib/events";

export function PaymentsView({
  entries,
  page = 1,
  more = false,
}: {
  entries: ReconciliationEntry[];
  page?: number;
  more?: boolean;
}) {
  return (
    <>
      <PageHeader title="Payment reconciliation">
        <p>
          Demo payments whose result did not fit the booking. They are listed
          here for a person to look into.
        </p>
      </PageHeader>
      {entries.length ? (
        <RecordTable
          label="Payments to look into"
          rows={entries}
          rowKey={({ reference }) => reference}
          columns={[
            {
              name: "Event",
              cell: (entry) => (
                <>
                  <span
                    lang={textLang(entry.event_title)}
                    className="block font-semibold"
                  >
                    {entry.event_title}
                  </span>
                  <span className="block max-w-xs">
                    {reconciliationMessages[entry.reason]}
                  </span>
                  <span className="block text-muted-foreground tabular-nums">
                    {dhakaDate(entry.received_at)} (Asia/Dhaka)
                  </span>
                </>
              ),
            },
            {
              name: "Expected",
              end: true,
              cell: (entry) => bdt(entry.expected_amount_minor),
            },
            {
              name: "Reported",
              end: true,
              cell: (entry) => (
                <>
                  {entry.currency === "BDT"
                    ? bdt(entry.amount_minor)
                    : `${entry.currency} ${entry.amount_minor} minor units`}
                  <span className="block text-muted-foreground capitalize">
                    {entry.outcome}
                  </span>
                </>
              ),
            },
            {
              name: "Booking",
              cell: (entry) => (
                <span className="capitalize">{entry.booking_state}</span>
              ),
            },
            {
              name: "References",
              cell: (entry) => (
                <details>
                  <summary className="text-link -my-2 min-h-9 w-fit content-center">
                    Show<span className="sr-only"> references</span>
                  </summary>
                  <dl className="mt-3 grid gap-1.5 text-xs">
                    {[
                      ["Payment", entry.reference],
                      ["Booking", entry.booking_id],
                      ["Attempt", entry.attempt_id],
                    ].map(([name, value]) => (
                      <div key={name}>
                        <dt className="text-muted-foreground">{name}</dt>
                        <dd className="font-mono break-all">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ),
            },
          ]}
        />
      ) : (
        <EmptyState
          icon={<CheckCircledIcon />}
          title={page > 1 ? "Nothing on this page" : "Every payment adds up"}
          description="A payment appears here when its amount, currency or time does not fit the booking."
        />
      )}
      <Pages
        label="Payment pages"
        page={page}
        more={more}
        href={(to) => `?page=${to}`}
      />
    </>
  );
}
