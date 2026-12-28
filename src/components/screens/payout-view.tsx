import { PageHeader } from "@/components/page-header";
import { AccountLine } from "@/components/payout-account";
import { PayoutBadge } from "@/components/payout-badge";
import { PrintButton } from "@/components/print-button";
import { moment } from "@/components/refund-steps";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Stepper } from "@/components/ui/stepper";
import { RecordTable } from "@/components/ui/record-table";
import { WrittenText } from "@/components/written-text";
import { dhakaDate, textLang } from "@/lib/events";
import {
  payoutNumber,
  type PayoutDetails,
  type StatementLine,
} from "@/lib/payouts";
import { amount, taka } from "@/lib/reports";
import { testMode } from "@/lib/test-mode";

/** One payout for its host, and the same for the administrators: where it is,
    where it goes and what it is made of. Nobody who bought a ticket is named. */
export function PayoutView({
  payout,
  back,
}: {
  payout: PayoutDetails;
  back: { href: string; label: string };
}) {
  const { state, statement, account, organizer_name } = payout;
  const requested = moment(payout.requested_at);
  const decided = moment(payout.decided_at);
  const sold = (statement ?? []).reduce((sum, { tickets }) => sum + tickets, 0);
  const line = "flex items-baseline justify-between gap-6";
  return (
    <>
      <PageHeader
        title={`Payout ${payoutNumber(payout)}`}
        badge={<PayoutBadge state={state} />}
        back={back}
        actions={
          statement && (
            <div className="flex flex-wrap gap-3 print:hidden">
              <a
                href={`/api/payouts/${payout.id}/statement`}
                download
                className={buttonVariants({ variant: "outline" })}
              >
                Download CSV
              </a>
              <PrintButton />
            </div>
          )
        }
      >
        <span lang={textLang(organizer_name)}>{organizer_name}</span>.{" "}
        {testMode.payout}
      </PageHeader>
      <p className="font-display text-5xl font-bold break-words tabular-nums">
        {taka(payout.amount_minor)}
      </p>
      {state === "rejected" ? (
        <Stepper
          label="Payout steps"
          steps={["Requested", "Rejected"]}
          times={[requested, decided]}
          current={2}
          failed
          className="mt-6 max-w-xl"
        />
      ) : (
        <Stepper
          label="Payout steps"
          steps={["Requested", "Approved", "Paid"]}
          // Approving it pays it, in one step.
          times={[requested, decided, decided]}
          current={state === "approved" ? 3 : 0}
          className="mt-6 max-w-2xl"
        />
      )}
      {payout.note && (
        <Notice tone="warning" className="mt-6 max-w-2xl">
          <p className="font-semibold">Why it was rejected</p>
          <WrittenText>{payout.note}</WrittenText>
          <p>The money is free again, so it can be part of a new request.</p>
        </Notice>
      )}
      <Card className="mt-8 grid max-w-3xl gap-6 p-5 sm:p-6 @xl:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <h2 className="font-sans text-sm font-normal text-muted-foreground">
            Paid to
          </h2>
          {account ? (
            <AccountLine account={account} />
          ) : (
            <p>No account was recorded with this payout.</p>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <h2 className="font-sans text-sm font-normal text-muted-foreground">
            Payment reference
          </h2>
          <p className="font-medium break-all tabular-nums">
            {payout.reference ??
              (state === "rejected"
                ? "It was not paid"
                : "It gets one when it is paid")}
          </p>
        </div>
      </Card>
      {statement && (
        <section aria-labelledby="statement" className="mt-10">
          <h2 id="statement" className="mb-4 text-2xl">
            Statement
          </h2>
          <RecordTable<StatementLine>
            label="Statement"
            rows={statement}
            rowKey={({ session_id }) => session_id}
            total={{
              session_id: "",
              event_title: "All sessions",
              starts_at: "",
              tickets: sold,
              sales_minor: payout.sales_minor,
              refunds_minor: payout.refunds_minor,
            }}
            columns={[
              {
                name: "Event and session",
                cell: ({ event_title, starts_at }) => (
                  <>
                    <span lang={textLang(event_title)} className="font-medium">
                      {event_title}
                    </span>
                    {starts_at && (
                      <span className="subtle block font-normal tabular-nums">
                        {dhakaDate(starts_at)} (Asia/Dhaka)
                      </span>
                    )}
                  </>
                ),
              },
              {
                name: "Tickets",
                end: true,
                cell: ({ tickets }) => tickets,
              },
              {
                name: "Sales (BDT)",
                end: true,
                cell: ({ sales_minor }) => amount(sales_minor),
              },
              {
                name: "Refunds (BDT)",
                end: true,
                cell: ({ refunds_minor }) => amount(refunds_minor),
              },
            ]}
          />
          <dl className="mt-5 ml-auto max-w-sm space-y-2 tabular-nums">
            <div className={line}>
              <dt>Sales after refunds</dt>
              <dd>{amount(payout.sales_minor - payout.refunds_minor)}</dd>
            </div>
            <div className={line}>
              <dt>Platform fee ({payout.fee_percent}%)</dt>
              <dd>{amount(-payout.fee_minor)}</dd>
            </div>
            <div className={`${line} border-t pt-3 text-lg font-semibold`}>
              <dt>{state === "approved" ? "Paid" : "To be paid"} (BDT)</dt>
              <dd>{amount(payout.amount_minor)}</dd>
            </div>
          </dl>
        </section>
      )}
    </>
  );
}
