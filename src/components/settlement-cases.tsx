"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { described, Field, FieldHelp } from "@/components/field";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { dhakaDate, textLang } from "@/lib/events";
import { mostNote, mostReference, type Settlement } from "@/lib/payouts";
import { taka } from "@/lib/reports";

type Action = "approve" | "reject";
/** In which field the words of a decision are, and what is missing without. */
const needed = {
  approve: ["reference", "Enter the payment reference."],
  reject: ["note", "Write a note that the host can read."],
} as const;

function Case({
  one,
  onDone,
  onRefused,
}: {
  one: Settlement;
  onDone: (one: Settlement, action: Action) => void;
  onRefused: (one: Settlement, error: string) => void;
}) {
  const { run, busy, sending, error, fields } = usePostPurchaseAction<{
    settlement: Settlement;
  }>(`/api/admin/settlements/${one.id}`);
  const [wrong, setWrong] = useState<Record<string, string[] | undefined>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!error || sending) return;
    if (!fields) heading.current?.focus();
    onRefused(one, error);
    // Only when an answer comes, not when the page has the newer list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, sending]);

  function decide(event: FormEvent<HTMLFormElement>, action: Action) {
    event.preventDefault();
    const [name, missing] = needed[action];
    const field = event.currentTarget.elements.namedItem(
      name,
    ) as HTMLInputElement;
    const words = field.value.trim();
    setWrong(words ? {} : { [name]: [missing] });
    if (!words) return field.focus();
    void run({ action, [name]: words }, () => onDone(one, action));
  }
  const problems = { ...fields, ...wrong };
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
            <form noValidate onSubmit={(event) => decide(event, "approve")}>
              <fieldset disabled={busy} className="min-w-0 space-y-3">
                <legend className="sr-only">Approve{of}</legend>
                <Field
                  id={`reference-${one.id}`}
                  name="reference"
                  label="Payment reference"
                  autoComplete="off"
                  maxLength={mostReference}
                  error={problems.reference}
                  hint="Where the payment is recorded. The host can read it."
                />
                <Button>Approve{of}</Button>
              </fieldset>
            </form>
            <form
              noValidate
              className="border-t pt-5"
              onSubmit={(event) => decide(event, "reject")}
            >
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
                    {...described(note, problems.note, true)}
                  />
                  <FieldHelp
                    id={note}
                    error={problems.note}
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
  approve: "was approved.",
  reject: "was rejected. Its money can be requested again.",
};
/** The payouts that wait. One goes away once it is decided, and what happened to
    it stands above the others. */
export function SettlementCases({
  settlements,
}: {
  settlements: Settlement[];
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
