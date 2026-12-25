import type {
  EarningFigures,
  EarningPart,
  Earnings,
  Payout,
  Settlement,
} from "@/lib/payouts";
import { labId } from "./fixtures";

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
    reference: "bKash TRX 9F4K2M7Q",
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
    ...payout(4, figures(12345650, 1000050), {}),
    organizer_name: "নদীর ধারের গান",
    own: false,
  },
  {
    ...payout(5, figures(95000), {}),
    organizer_name: "Nadia",
    own: true,
  },
];
export const labDecided = (): Settlement[] =>
  past()
    .slice(1)
    .map((one) => ({
      ...one,
      organizer_name: "Tin Roof Collective",
      own: false,
    }));
