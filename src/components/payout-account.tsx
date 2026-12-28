"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Field } from "@/components/field";
import { AccountTile } from "@/components/payment-method";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Notice } from "@/components/ui/notice";
import { textLang } from "@/lib/events";
import { paymentKinds } from "@/lib/payment-methods";
import {
  accountKind,
  accountName,
  type PayoutAccount as Account,
} from "@/lib/payouts";

/** The account as a line with its drawn tile. */
export function AccountLine({ account }: { account: Account }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <AccountTile kind={account.kind} />
      <div className="min-w-0">
        <p
          lang={textLang(account.provider)}
          className="font-medium wrap-anywhere tabular-nums"
        >
          {accountName(account)}
        </p>
        <p className="subtle wrap-anywhere">
          {accountKind(account)} ·{" "}
          <span lang={textLang(account.holder)}>{account.holder}</span>
        </p>
      </div>
    </div>
  );
}

/** The first field of the form, for somebody who needs an account first. */
export const accountField = "payout-holder";

/** Where the host is paid. A number longer than 4 digits is stopped here, before
    it leaves the page, and by the server and the database too. */
export function PayoutAccount({ account }: { account: Account | null }) {
  const { run, busy, sending, error, fields } = usePostPurchaseAction<{
    account: Account;
  }>("/api/host/payout-account");
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<Account["kind"]>(account?.kind ?? "bank");
  const [wrong, setWrong] = useState<string[]>();
  const change = useRef<HTMLButtonElement>(null);
  const open = editing || !account;
  const last = useRef(open);
  // The form and the button take each other's place, and the focus goes along.
  useEffect(() => {
    if (last.current === open) return;
    last.current = open;
    if (open) document.getElementById(accountField)?.focus();
    else change.current?.focus();
  }, [open]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const right = /^\s*[0-9]{4}\s*$/.test(String(data.last4));
    setWrong(right ? undefined : ["Enter only the last 4 digits."]);
    if (!right)
      return (
        event.currentTarget.elements.namedItem("last4") as HTMLInputElement
      ).focus();
    void run(data, () => setEditing(false));
  }
  return (
    <section aria-labelledby="payout-account" className="mt-12">
      <h2 id="payout-account" className="text-2xl">
        Payout account
      </h2>
      {!open ? (
        <div className="mt-4 flex max-w-2xl flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
          <AccountLine account={account} />
          <Button
            ref={change}
            variant="outline"
            className="needs-script"
            onClick={() => {
              setKind(account.kind);
              setEditing(true);
            }}
          >
            Change account
          </Button>
        </div>
      ) : (
        <>
          <p className="mt-1 max-w-prose text-muted-foreground">
            Where your payouts go. A payout that you requested already keeps the
            account it was requested with.
          </p>
          <form
            noValidate
            onSubmit={save}
            className="mt-4 max-w-2xl rounded-xl border bg-card p-5 sm:p-6"
          >
            <fieldset disabled={busy} className="min-w-0 space-y-5">
              <legend className="sr-only">Payout account</legend>
              <div
                role="radiogroup"
                aria-label="Kind of account"
                className="grid gap-2 @lg:grid-cols-2"
              >
                {(["bank", "wallet"] as const).map((name) => (
                  <label
                    key={name}
                    className="flex min-h-14 cursor-pointer items-center gap-4 rounded-lg border border-input px-4 py-2 transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-secondary"
                  >
                    <Checkbox
                      type="radio"
                      name="kind"
                      value={name}
                      checked={kind === name}
                      onChange={() => setKind(name)}
                    />
                    <AccountTile kind={name} className="bg-card" />
                    <span className="font-medium">{paymentKinds[name]}</span>
                  </label>
                ))}
              </div>
              <Field
                id={accountField}
                name="holder"
                label="Name of the account holder"
                autoComplete="off"
                maxLength={100}
                defaultValue={account?.holder}
                error={fields?.holder}
              />
              <Field
                id="payout-provider"
                name="provider"
                label={
                  kind === "bank" ? "Name of the bank" : "Name of the wallet"
                }
                autoComplete="off"
                maxLength={80}
                defaultValue={account?.provider}
                error={fields?.provider}
              />
              <Field
                id="payout-last4"
                name="last4"
                label="Last 4 digits of the account number"
                inputMode="numeric"
                autoComplete="off"
                defaultValue={account?.last4}
                error={wrong ?? fields?.last4}
                hint="We only keep the last 4 digits. That is enough to tell your accounts apart, and nobody can use them."
              />
              {error && !fields && (
                <Notice tone="danger" role="alert">
                  {error}
                </Notice>
              )}
              <div className="flex flex-wrap gap-3">
                <Button variant="outline">
                  {sending ? "Saving…" : "Save account"}
                </Button>
                {account && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </fieldset>
          </form>
        </>
      )}
    </section>
  );
}
