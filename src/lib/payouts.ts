/** Sales less refunds less the platform's fee. All in paisas. */
export type EarningFigures = {
  sales_minor: number;
  /** Positive. */
  refunds_minor: number;
  /** Below zero when more was paid back than sold: that part comes back. */
  fee_minor: number;
  amount_minor: number;
};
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
};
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
export type SettlementList = "requested" | "decided";
export const mostReference = 100;
export const mostNote = 500;
/** On every page about payouts. */
export const recordsOnly =
  "These are records only. TixWix does not move real money.";
