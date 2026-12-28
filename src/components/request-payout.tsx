"use client";

import { useEffect, useRef, useState } from "react";
import { accountField, AccountLine } from "@/components/payout-account";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import type { EarningFigures, Payout, PayoutAccount } from "@/lib/payouts";
import { taka } from "@/lib/reports";

/** Asks for everything that can be paid now. It first shows the amount, the fee
    and the account, and the server refuses another amount than this one. */
export function RequestPayout({
  due,
  feePercent,
  account,
}: {
  due: EarningFigures;
  feePercent: number;
  /** Null without one. Undefined on a database without payout accounts, where a
      payout is requested at once. */
  account?: PayoutAccount | null;
}) {
  const { run, busy, sending, error } = usePostPurchaseAction<{
    payout: Payout;
  }>("/api/host/payouts");
  const [made, setMade] = useState<Payout | null>(null);
  const [asking, setAsking] = useState(false);
  const [needed, setNeeded] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const nothing = due.amount_minor <= 0;
  const open = asking && !!account && !nothing;
  // The button cannot be used once its work is done, so the focus moves on.
  useEffect(() => {
    if (made && !busy && document.activeElement === document.body)
      status.current?.focus();
  }, [made, busy]);
  useEffect(() => {
    if (open) question.current?.focus();
  }, [open]);

  const request = () => {
    setMade(null);
    void run(
      account ? { amount_minor: due.amount_minor } : {},
      ({ payout }) => {
        setAsking(false);
        setMade(payout ?? null);
      },
    );
  };
  const line = "flex items-baseline justify-between gap-6";
  return (
    <div className="mt-4">
      {open ? (
        <div className="max-w-md space-y-4 rounded-xl border border-input bg-card p-5">
          <h3 ref={question} tabIndex={-1} className="text-xl outline-none">
            Request this payout?
          </h3>
          <dl className="space-y-1.5 tabular-nums">
            <div className={line}>
              <dt>Sales after refunds</dt>
              <dd>{taka(due.sales_minor - due.refunds_minor)}</dd>
            </div>
            <div className={line}>
              <dt>Platform fee ({feePercent}%)</dt>
              <dd>{taka(-due.fee_minor)}</dd>
            </div>
            <div className={`${line} border-t pt-2 text-lg font-semibold`}>
              <dt>You are paid</dt>
              <dd>{taka(due.amount_minor)}</dd>
            </div>
          </dl>
          <AccountLine account={account} />
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy} onClick={request}>
              {sending ? "Requesting…" : "Confirm request"}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                requestAnimationFrame(() => button.current?.focus());
              }}
            >
              Go back
            </Button>
          </div>
        </div>
      ) : (
        <Button
          ref={button}
          size="lg"
          className="needs-script"
          disabled={busy || nothing}
          onClick={() => {
            setMade(null);
            if (account === undefined) return request();
            setNeeded(!account);
            if (account) setAsking(true);
            else document.getElementById(accountField)?.focus();
          }}
        >
          {sending ? "Requesting…" : "Request payout"}
        </Button>
      )}
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className={`text-sm outline-none not-empty:mt-3 ${error ? "text-destructive" : "font-medium"}`}
      >
        {error ||
          (made
            ? `You requested ${taka(made.amount_minor)}. An administrator checks it next.`
            : needed && !account
              ? "Add a payout account below first."
              : "")}
      </p>
    </div>
  );
}
