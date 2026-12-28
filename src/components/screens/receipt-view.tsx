import Link from "next/link";
import { Logo } from "@/components/logo";
import { AccountTile } from "@/components/payment-method";
import { PrintButton } from "@/components/print-button";
import { moment } from "@/components/refund-steps";
import { Card } from "@/components/ui/card";
import { receiptNumber, type PaymentAttempt } from "@/lib/checkout";
import { dhakaDate, textLang } from "@/lib/events";
import { methodName, paymentMethod } from "@/lib/payment-methods";
import { pointsText } from "@/lib/points";
import type { RefundRecord } from "@/lib/post-purchase";
import { amount } from "@/lib/reports";
import type { Reservation } from "@/lib/reservations";
import { testMode } from "@/lib/test-mode";

const money = (minor: number) => `BDT\u00a0${amount(minor)}`;
const refundNames: Record<RefundRecord["state"], string> = {
  processing: "Refund in progress",
  uncertain: "Refund being checked",
  failed: "Refund that failed",
  succeeded: "Refunded",
};
const line = "flex items-baseline justify-between gap-6";

/** What was paid, as a page to print or keep. */
export function ReceiptView({
  booking,
  payment,
  refunds,
}: {
  booking: Reservation;
  payment: PaymentAttempt;
  refunds: RefundRecord[];
}) {
  const method = paymentMethod(payment.method);
  // Oldest first, as they came. One that failed gave nothing back.
  const later = refunds
    .filter(({ state, amount_minor }) => state !== "failed" && amount_minor > 0)
    .reverse();
  const back = later
    .filter(({ state }) => state === "succeeded")
    .reduce((sum, { amount_minor }) => sum + amount_minor, 0);
  const facts = [
    ["Receipt number", receiptNumber(payment)],
    [
      "Paid on",
      `${dhakaDate(booking.confirmed_at ?? payment.created_at)} (Asia/Dhaka)`,
    ],
  ];
  return (
    <div className="page max-w-3xl print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link href={`/checkout/${booking.id}/tickets`} className="text-link">
          Your tickets
        </Link>
        <PrintButton />
      </div>
      <Card className="p-5 sm:p-10 print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-x-10 gap-y-6">
          <div>
            <Logo />
            <h1 className="page-title mt-5 text-4xl">Receipt</h1>
          </div>
          <dl className="space-y-3 text-sm sm:text-right">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </header>
        <section className="mt-8 border-t pt-6">
          <h2
            lang={textLang(booking.event_title)}
            className="text-2xl break-words"
          >
            {booking.event_title}
          </h2>
          <p className="mt-1 font-medium tabular-nums">
            {dhakaDate(booking.starts_at)}{" "}
            <span className="font-normal text-muted-foreground">
              (Asia/Dhaka)
            </span>
          </p>
          {booking.venue_name && (
            <p lang={textLang(booking.venue_name)} className="subtle">
              {booking.venue_name}
            </p>
          )}
        </section>
        <table className="mt-6 w-full border-t text-left tabular-nums">
          <caption className="sr-only">Tickets</caption>
          <thead className="text-sm text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2.5 pr-4 font-medium">
                Ticket
              </th>
              <th
                scope="col"
                className="py-2.5 pr-4 text-right font-medium max-sm:hidden"
              >
                Price
              </th>
              <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                Number
              </th>
              <th scope="col" className="py-2.5 text-right font-medium">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {booking.items.map((item) => (
              <tr key={item.id} className="border-b align-top">
                <td className="py-3 pr-4">
                  <span lang={textLang(item.label)} className="font-medium">
                    {item.label}
                  </span>
                  {item.label !== item.category_name && (
                    <span
                      lang={textLang(item.category_name)}
                      className="subtle block"
                    >
                      {item.category_name}
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4 text-right max-sm:hidden">
                  {money(item.unit_price_minor)}
                </td>
                <td className="py-3 pr-4 text-right">{item.quantity}</td>
                <td className="py-3 text-right">
                  {money(item.unit_price_minor * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="mt-5 ml-auto max-w-sm space-y-2 tabular-nums">
          {payment.discount_minor > 0 && (
            <>
              <div className={line}>
                <dt>Subtotal</dt>
                <dd>{money(payment.subtotal_minor)}</dd>
              </div>
              <div className={line}>
                <dt>
                  {payment.points_used
                    ? `${pointsText(payment.points_used)} used`
                    : payment.promo_code
                      ? `Promo code ${payment.promo_code}`
                      : "Discount"}
                </dt>
                <dd>{money(-payment.discount_minor)}</dd>
              </div>
            </>
          )}
          <div className={`${line} border-t pt-3 text-lg font-semibold`}>
            <dt>Total paid</dt>
            <dd>{money(payment.amount_minor)}</dd>
          </div>
          {later.map((refund) => (
            <div key={refund.id} className={line}>
              <dt>
                {refundNames[refund.state]}
                <span className="subtle block">
                  {moment(refund.updated_at)}
                </span>
              </dt>
              <dd>{money(-refund.amount_minor)}</dd>
            </div>
          ))}
          {back > 0 && (
            <div className={`${line} border-t pt-3 font-semibold`}>
              <dt>Paid after refunds</dt>
              <dd>{money(payment.amount_minor - back)}</dd>
            </div>
          )}
        </dl>
        <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
          <div className="flex items-center gap-4">
            {method && <AccountTile kind={method.kind} />}
            <div>
              <h2 className="font-sans text-sm font-normal text-muted-foreground">
                Way of payment
              </h2>
              <p className="font-medium tabular-nums">
                {methodName(payment.method)}
              </p>
            </div>
          </div>
          <p className="text-sm font-medium">{testMode.ticket}</p>
        </section>
      </Card>
    </div>
  );
}
