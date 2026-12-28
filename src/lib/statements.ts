import { payoutNumber, type PayoutDetails } from "@/lib/payouts";
import { csvFile, plainMoney, textCell, whenCell } from "@/lib/reports";
import { testMode } from "@/lib/test-mode";

/** The statement of a payout as a file. The last column adds up to what is paid,
    because the fee stands in it below zero. */
export function statementFile(payout: PayoutDetails) {
  return csvFile(
    [
      "Payout",
      "What",
      "Session (Asia/Dhaka)",
      "Tickets sold",
      "Sales (BDT)",
      "Refunds (BDT)",
      "Amount (BDT)",
    ],
    [
      ...(payout.statement ?? []).map((line) => [
        textCell(payoutNumber(payout)),
        textCell(line.event_title),
        whenCell(line.starts_at),
        String(line.tickets),
        plainMoney(line.sales_minor),
        plainMoney(line.refunds_minor),
        plainMoney(line.sales_minor - line.refunds_minor),
      ]),
      [
        textCell(payoutNumber(payout)),
        textCell(`Platform fee (${payout.fee_percent}%)`),
        textCell(""),
        "",
        "",
        "",
        plainMoney(-payout.fee_minor),
      ],
      [
        textCell(payoutNumber(payout)),
        textCell(testMode.payout),
        textCell(""),
        "",
        "",
        "",
        "",
      ],
    ],
  );
}
export const statementFileName = (payout: PayoutDetails) =>
  `tixwix-${payoutNumber(payout)}.csv`;
