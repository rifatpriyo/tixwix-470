"use client";

import { useEffect, useState } from "react";
import { EarningsView } from "@/components/screens/earnings-view";
import { SettlementsView } from "@/components/screens/settlements-view";
import type { EarningFigures, Earnings, Settlement } from "@/lib/payouts";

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
export function LabEarningsPage({ first }: { first: Earnings }) {
  const [earnings, setEarnings] = useState(first);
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
            id: "new",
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
  return <EarningsView earnings={earnings} />;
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
  return <SettlementsView settlements={settlements} list="requested" />;
}
