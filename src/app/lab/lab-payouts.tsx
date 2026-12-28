"use client";

import { useEffect, useState } from "react";
import { EarningsView } from "@/components/screens/earnings-view";
import { SettlementsView } from "@/components/screens/settlements-view";
import type {
  EarningFigures,
  Earnings,
  PayoutAccount,
  Settlement,
} from "@/lib/payouts";
import { labSummary } from "./payout-fixtures";

const none: EarningFigures = {
  sales_minor: 0,
  refunds_minor: 0,
  fee_minor: 0,
  amount_minor: 0,
};
const plus = (a: EarningFigures, b: EarningFigures): EarningFigures => ({
  sales_minor: a.sales_minor + b.sales_minor,
  refunds_minor: a.refunds_minor + b.refunds_minor,
  fee_minor: a.fee_minor + b.fee_minor,
  amount_minor: a.amount_minor + b.amount_minor,
});

/** Earnings with a button that works: the money moves to what is requested. */
export function LabEarningsPage({
  first,
  account: before,
}: {
  first: Earnings;
  account: PayoutAccount | null;
}) {
  const [earnings, setEarnings] = useState(first);
  const [account, setAccount] = useState(before);
  useEffect(() => {
    const next = (event: Event) =>
      setAccount((event as CustomEvent<PayoutAccount>).detail);
    window.addEventListener("lab:account", next);
    return () => window.removeEventListener("lab:account", next);
  }, []);
  useEffect(() => {
    const next = () =>
      setEarnings(({ parts, payouts, ...rest }) => ({
        ...rest,
        parts: {
          ...parts,
          payable: none,
          requested: plus(parts.requested, parts.payable),
        },
        payouts: [
          {
            ...parts.payable,
            id: "1ab00000-0000-4000-8000-000000000099",
            state: "requested",
            fee_percent: rest.fee_percent,
            requested_at: new Date().toISOString(),
            decided_at: null,
            reference: null,
            note: null,
          },
          ...payouts,
        ],
      }));
    window.addEventListener("lab:payout", next);
    return () => window.removeEventListener("lab:payout", next);
  }, []);
  return <EarningsView earnings={earnings} account={account} />;
}

/** The queue. A payout leaves it once it is decided. */
export function LabSettlements({ first }: { first: Settlement[] }) {
  const [settlements, setSettlements] = useState(first);
  useEffect(() => {
    const next = (event: Event) => {
      const { id } = (event as CustomEvent<{ id: string }>).detail;
      setSettlements((now) => now.filter((one) => one.id !== id));
    };
    window.addEventListener("lab:settlement", next);
    return () => window.removeEventListener("lab:settlement", next);
  }, []);
  return (
    <SettlementsView
      settlements={settlements}
      summary={labSummary}
      list="requested"
    />
  );
}
