import type {
  EarningFigures,
  EarningPart,
  Earnings,
  Payout,
  PayoutAccount,
  PayoutDetails,
  Settlement,
  SettlementSummary,
} from "@/lib/payouts";
import { labEvents, labId } from "./fixtures";

export const labAccount: PayoutAccount = {
  kind: "bank",
  holder: "Tin Roof Collective",
  provider: "City Bank",
  last4: "4821",
};
const wallet: PayoutAccount = {
  kind: "wallet",
  holder: "নদীর ধারের গান",
  provider: "A mobile wallet",
  last4: "0117",
};
const day = 24 * 3_600_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
const feePercent = 5;
const figures = (sales: number, refunds = 0): EarningFigures => {
  const fee_minor = Math.round(((sales - refunds) * feePercent) / 100);
  return {
    sales_minor: sales,
    refunds_minor: refunds,
    fee_minor,
    amount_minor: sales - refunds - fee_minor,
  };
};
const none = figures(0);
const payout = (
  number: number,
  money: EarningFigures,
  decision: Partial<Payout>,
): Payout => ({
  ...money,
  id: labId(31, number),
  state: "requested",
  fee_percent: feePercent,
  requested_at: ago(number * 9),
  decided_at: null,
  reference: null,
  note: null,
  account: labAccount,
  ...decision,
});
const past = () => [
  payout(1, figures(420000, 30000), {}),
  payout(2, figures(1250000, 87500), {
    state: "rejected",
    decided_at: ago(16),
    note: "The account name does not match your organizer name.\nPlease check it, and request the payout again.",
  }),
  payout(3, figures(980000), {
    state: "approved",
    decided_at: ago(25),
    reference: "TWP-20261204-7K3Q9D",
  }),
];

export type LabEarnings = "usual" | "below" | "empty";
/** Earnings whose parts add up to their totals. */
export function labEarnings(kind: LabEarnings): Earnings {
  const empty = kind === "empty";
  const parts: Record<EarningPart, EarningFigures> = {
    payable: empty
      ? none
      : kind === "below"
        ? figures(0, 45000)
        : figures(1375050, 87500),
    waiting: empty ? none : figures(2640000, 120000),
    canceled: kind === "usual" ? figures(180000, 60000) : none,
    requested: kind === "usual" ? figures(420000, 30000) : none,
    approved: empty ? none : figures(980000),
  };
  const all = Object.values(parts);
  const sum = (name: keyof EarningFigures) =>
    all.reduce((total, one) => total + one[name], 0);
  return {
    fee_percent: feePercent,
    totals: {
      sales_minor: sum("sales_minor"),
      refunds_minor: sum("refunds_minor"),
      fee_minor: sum("fee_minor"),
      amount_minor: sum("amount_minor"),
    },
    parts,
    payouts: empty ? [] : kind === "below" ? past().slice(2) : past(),
  };
}

/** Three that wait, the last one of the administrator who looks at them. */
export const labSettlements = (): Settlement[] => [
  {
    ...payout(1, figures(420000, 30000), {}),
    organizer_name: "Tin Roof Collective",
    own: false,
  },
  {
    ...payout(4, figures(12345650, 1000050), { account: wallet }),
    organizer_name: "নদীর ধারের গান",
    own: false,
  },
  {
    // From before payouts had an account.
    ...payout(5, figures(95000), { account: null }),
    organizer_name: "Nadia",
    own: true,
  },
];
export const labSummary: SettlementSummary = {
  waiting: 3,
  waiting_minor: 370500 + 10778320 + 90250,
  paid_this_month_minor: 931000,
  fees_minor: 49000,
};
export type LabPayout = "requested" | "paid" | "rejected";
/** One payout with a statement that adds up to it. */
export function labPayout(kind: LabPayout): PayoutDetails {
  const [requested, rejected, paid] = past();
  const one = { requested, rejected, paid }[kind];
  const [first, second] = labEvents();
  const line = (
    index: number,
    event: { title: string; sessions: { starts_at: string | null }[] },
    tickets: number,
    sales_minor: number,
    refunds_minor = 0,
  ) => ({
    session_id: labId(32, index),
    event_title: event.title,
    starts_at: ago(20 - index),
    tickets,
    sales_minor,
    refunds_minor,
  });
  const part = one.sales_minor / 4;
  return {
    ...one,
    organizer_name: "Tin Roof Collective",
    own: true,
    statement:
      kind === "rejected"
        ? null
        : [
            line(1, first, 12, part * 3, one.refunds_minor),
            line(2, second, 5, part),
          ],
  };
}
export const labDecided = (): Settlement[] =>
  past()
    .slice(1)
    .map((one) => ({
      ...one,
      organizer_name: "Tin Roof Collective",
      own: false,
    }));
