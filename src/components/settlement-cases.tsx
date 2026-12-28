"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { described, FieldHelp } from "@/components/field";
import { AccountLine } from "@/components/payout-account";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { dhakaDate, textLang } from "@/lib/events";
import {
  accountName,
  mostNote,
  payoutNumber,
  type Settlement,
} from "@/lib/payouts";
import { taka } from "@/lib/reports";

type Action = "approve" | "reject";

function Case({
  one,
  statement,
  onDone,
  onRefused,
}: {
  one: Settlement;
  /** Whether payouts have a page with their statement. */
  statement: boolean;
  onDone: (one: Settlement, action: Action) => void;
  onRefused: (one: Settlement, error: string) => void;
}) {
  const { run, busy, sending, error, fields } = usePostPurchaseAction<{
    settlement: Settlement;
  }>(`/api/admin/settlements/${one.id}`);
  const [wrong, setWrong] = useState<string[]>();
  const [asking, setAsking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const approve = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!error || sending) return;
    if (!fields) heading.current?.focus();
    onRefused(one, error);
    // Only when an answer comes, not when the page has the newer list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, sending]);

  useEffect(() => {
    if (asking) question.current?.focus();
  }, [asking]);

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem(
      "note",
    ) as HTMLTextAreaElement;
    const words = field.value.trim();
    setWrong(words ? undefined : ["Write a note that the host can read."]);
    if (!words) return field.focus();
    void run({ action: "reject", note: words }, () => onDone(one, "reject"));
  }
  const problem = wrong ?? fields?.note;
  const of = (
    <span className="sr-only"> the payout of {one.organizer_name}</span>
  );
  const note = `note-${one.id}`;
  return (
    <Card asChild>
      <li className="grid gap-x-10 gap-y-6 p-5 sm:p-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="min-w-0">
          <h2
            ref={heading}
            tabIndex={-1}
            lang={textLang(one.organizer_name)}
            className="text-xl wrap-anywhere outline-none"
          >
            {one.organizer_name}
          </h2>
          <p className="mt-1 text-3xl font-semibold break-words">
            {taka(one.amount_minor)}
          </p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm tabular-nums">
            {[
              ["Sales", taka(one.sales_minor)],
              ["Refunds", taka(one.refunds_minor)],
              [`Fee (${one.fee_percent}%)`, taka(one.fee_minor)],
              ["Requested", `${dhakaDate(one.requested_at)} (Asia/Dhaka)`],
            ].map(([name, value]) => (
              <div key={name} className="contents">
                <dt className="text-muted-foreground">{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 border-t pt-4">
            {one.account ? (
              <AccountLine account={one.account} />
            ) : (
              <p className="subtle">No account was recorded with it.</p>
            )}
          </div>
          {statement && (
            <Link
              href={`/admin/settlements/${one.id}`}
              className="text-link mt-4 inline-block text-sm"
            >
              Statement of {payoutNumber(one)}
            </Link>
          )}
        </div>
        {one.own ? (
          <Notice className="self-start">
            This is your own payout. Another administrator has to decide.
          </Notice>
        ) : (
          <div className="min-w-0 space-y-5">
            {error && !fields && (
              <Notice tone="danger" role="alert">
                {error}
              </Notice>
            )}
            {asking ? (
              <div className="space-y-4 rounded-lg border border-input p-4">
                <h3
                  ref={question}
                  tabIndex={-1}
                  className="text-xl outline-none"
                >
                  Pay {taka(one.amount_minor)}?
                </h3>
                <p className="wrap-anywhere">
                  To{" "}
                  {one.account ? (
                    <>
                      <span lang={textLang(one.account.holder)}>
                        {one.account.holder}
                      </span>
                      , {accountName(one.account)}
                    </>
                  ) : (
                    <span lang={textLang(one.organizer_name)}>
                      {one.organizer_name}
                    </span>
                  )}
                  . The payment reference is made for you, and the host sees
                  “Paid” at once.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run({ action: "approve" }, () =>
                        onDone(one, "approve"),
                      )
                    }
                  >
                    {sending ? "Paying…" : "Confirm payment"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setAsking(false);
                      requestAnimationFrame(() => approve.current?.focus());
                    }}
                  >
                    Go back
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                ref={approve}
                className="needs-script"
                disabled={busy}
                onClick={() => setAsking(true)}
              >
                Approve and pay{of}
              </Button>
            )}
            <form noValidate className="border-t pt-5" onSubmit={reject}>
              <fieldset disabled={busy} className="min-w-0 space-y-3">
                <legend className="sr-only">Reject{of}</legend>
                <div className="space-y-2">
                  <Label htmlFor={note}>Note for the host</Label>
                  <Textarea
                    id={note}
                    name="note"
                    rows={2}
                    dir="auto"
                    maxLength={mostNote}
                    {...described(note, problem, true)}
                  />
                  <FieldHelp
                    id={note}
                    error={problem}
                    hint="Why it is rejected. The money can then be requested again."
                  />
                </div>
                <Button variant="outline">Reject{of}</Button>
              </fieldset>
            </form>
            <p role="status" className="sr-only">
              {busy && "Saving…"}
            </p>
          </div>
        )}
      </li>
    </Card>
  );
}

const done: Record<Action, string> = {
  approve: "was paid.",
  reject: "was rejected. Its money can be requested again.",
};
/** The payouts that wait. One goes away once it is decided, and what happened to
    it stands above the others. */
export function SettlementCases({
  settlements,
  statements = false,
}: {
  settlements: Settlement[];
  /** Whether payouts have a page with their statement. */
  statements?: boolean;
}) {
  const [last, setLast] = useState<{ one: Settlement; words: string } | null>(
    null,
  );
  const news = useRef<HTMLParagraphElement>(null);
  const gone = last && !settlements.some(({ id }) => id === last.one.id);
  useEffect(() => {
    // Only somebody whose button has just gone is led here.
    if (gone && document.activeElement === document.body) news.current?.focus();
  }, [gone, last]);
  return (
    <>
      {gone && (
        <p
          ref={news}
          tabIndex={-1}
          className="mb-4 max-w-prose wrap-anywhere outline-none"
        >
          The payout of {taka(last.one.amount_minor)} to{" "}
          <span lang={textLang(last.one.organizer_name)}>
            {last.one.organizer_name}
          </span>{" "}
          {last.words}
        </p>
      )}
      <ul className="grid gap-4">
        {settlements.map((one) => (
          <Case
            key={one.id}
            one={one}
            statement={statements}
            onDone={(one, action) => setLast({ one, words: done[action] })}
            onRefused={(one, error) =>
              setLast({ one, words: `was not changed: ${error}` })
            }
          />
        ))}
      </ul>
    </>
  );
}
