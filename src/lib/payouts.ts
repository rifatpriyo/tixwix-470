import { paymentKinds, type AccountKind } from "@/lib/payment-methods";

/** Sales less refunds less the platform's fee. All in paisas. */
export type EarningFigures = {
  sales_minor: number;
  /** Positive. */
  refunds_minor: number;
  /** Below zero when more was paid back than sold: that part comes back. */
  fee_minor: number;
  amount_minor: number;
};
/** Where a host wants to be paid. TixWix never has more than the last 4 digits. */
export type PayoutAccount = {
  kind: Exclude<AccountKind, "card">;
  holder: string;
  /** The name of the bank or wallet. */
  provider: string;
  last4: string;
};
export const accountName = ({ provider, last4 }: PayoutAccount) =>
  `${provider}, ending ${last4}`;
export const accountKind = ({ kind }: PayoutAccount) => paymentKinds[kind];
export type PayoutState = "requested" | "approved" | "rejected";
export type Payout = EarningFigures & {
  id: string;
  state: PayoutState;
  /** The fee when the payout was requested. */
  fee_percent: number;
  requested_at: string;
  decided_at: string | null;
  /** Of the payment, for an approved one. */
  reference: string | null;
  /** Why it was rejected. */
  note: string | null;
  /** The account it was asked for with. Null on an older payout, and this is
      missing on a database without 20270103090000_payments_and_payouts.sql. */
  account?: PayoutAccount | null;
};
export const payoutNumber = ({ id }: Pick<Payout, "id">) =>
  `PO-${id.slice(0, 8).toUpperCase()}`;
/** Where money stands. The parts add up to the totals. */
export type EarningPart =
  "payable" | "waiting" | "canceled" | "requested" | "approved";
export type Earnings = {
  fee_percent: number;
  totals: EarningFigures;
  parts: Record<EarningPart, EarningFigures>;
  /** One more than a page shows when there is a next page. */
  payouts: Payout[];
};
export type Settlement = Payout & {
  organizer_name: string;
  /** The administrator who looks at it is its host too. */
  own: boolean;
};
/** What one payout is made of, by session. It names no buyer. */
export type StatementLine = {
  session_id: string;
  event_title: string;
  starts_at: string;
  tickets: number;
  sales_minor: number;
  refunds_minor: number;
};
export type PayoutDetails = Settlement & {
  /** Null for a rejected payout, which has given its sales up. */
  statement: StatementLine[] | null;
};
export type SettlementSummary = {
  waiting: number;
  waiting_minor: number;
  /** Since the first of the month in Dhaka. */
  paid_this_month_minor: number;
  /** Of every payout that was paid. */
  fees_minor: number;
};
export type SettlementList = "requested" | "decided";
export const mostNote = 500;
