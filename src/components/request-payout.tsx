"use client";

import { useEffect, useRef, useState } from "react";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import type { Payout } from "@/lib/payouts";
import { taka } from "@/lib/reports";

/** Asks for everything that can be paid now. */
export function RequestPayout({ amount }: { amount: number }) {
  const { run, busy, sending, error } = usePostPurchaseAction<{
    payout: Payout;
  }>("/api/host/payouts");
  const [made, setMade] = useState<Payout | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const nothing = amount <= 0;
  // The button cannot be used once its work is done, so the focus moves on.
  useEffect(() => {
    if (made && !busy && document.activeElement === document.body)
      status.current?.focus();
  }, [made, busy]);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
      <Button
        className="needs-script"
        disabled={busy || nothing}
        onClick={() => {
          setMade(null);
          void run({}, ({ payout }) => setMade(payout ?? null));
        }}
      >
        {sending ? "Requesting…" : "Request payout"}
      </Button>
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className={
          error
            ? "text-sm text-destructive outline-none"
            : "text-sm font-medium outline-none"
        }
      >
        {error ||
          (made &&
            `You requested ${taka(made.amount_minor)}. An administrator decides next.`)}
      </p>
    </div>
  );
}
