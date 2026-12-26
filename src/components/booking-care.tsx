"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Notice } from "@/components/ui/notice";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { listed } from "@/lib/best-seats";
import { bdt, dhakaDate, textLang } from "@/lib/events";
import {
  policyTerms,
  type BookingCare as Care,
  type RefundMode,
  type RefundRecord,
} from "@/lib/post-purchase";

const reasons = {
  voluntary: "Customer cancellation",
  organizer_cancel: "Organizer cancellation",
  declined_reschedule: "Declined reschedule",
};
/** What a confirmed refund does, said before the button that does it. */
export const consequences: Record<RefundMode, string> = {
  voluntary:
    "The codes of these tickets stop working at once. They only work again if the refund fails.",
  organizer_cancel:
    "The session will not take place, so you get back everything you paid.",
  declined_reschedule:
    "You give up these tickets for good and get back everything you paid for them.",
};
const decisions = {
  pending: "Please choose",
  accepted: "You accepted the new date",
  declined: "You declined the new date",
  superseded: "Replaced by a later change",
};
export const refundStates: Record<
  RefundRecord["state"],
  [tone: "secondary" | "success" | "destructive" | "warning", text: string]
> = {
  processing: ["secondary", "The refund is on its way."],
  succeeded: ["success", "The refund went through. The tickets are canceled."],
  failed: ["destructive", "The refund did not go through."],
  uncertain: [
    "warning",
    "We do not know yet whether the refund went through. Someone is checking, so there is nothing for you to do.",
  ],
};

/** Asks for the money back for these tickets. The amount is the one that the
    database named, and it refuses another. Pressed again after a lost answer, it
    is the same request and not a second refund. */
export function useRefund(id: string, care: Care) {
  const action = usePostPurchaseAction<{ refund: RefundRecord }>(
    `/api/reservations/${id}/care`,
  );
  const retry = useRef<{ signature: string; key: string }>(null);
  function refund(
    options: Care["options"],
    onDone: (refund?: RefundRecord) => void,
  ) {
    const input = {
      action: "refund",
      mode: care.mode,
      change_id: care.schedule?.id ?? null,
      ticket_ids: options.map((option) => option.id),
      amount_minor: options.reduce(
        (total, option) => total + option.refund_minor,
        0,
      ),
    };
    const signature = JSON.stringify(input);
    if (retry.current?.signature !== signature)
      retry.current = { signature, key: crypto.randomUUID() };
    void action.run(
      { ...input, idempotency_key: retry.current.key },
      (answer) => {
        retry.current = null;
        onDone(answer.refund);
      },
    );
  }
  return { ...action, refund };
}

export function BookingCare({
  id,
  care,
  demo,
  offers = {},
  passed = [],
}: {
  id: string;
  care: Care;
  demo: boolean;
  /** Who the tickets are waiting for that are on offer, by the ticket's id. */
  offers?: Record<string, string>;
  /** The ids of the tickets that somebody else has now. */
  passed?: string[];
}) {
  const { run, busy, error, refund } = useRefund(id, care);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const review = useRef<HTMLButtonElement>(null);
  const gone = care.options.filter(({ id }) => passed.includes(id));
  // Somebody with no ticket left is not asked about a new date any more. What
  // they once answered may be about a date that has changed again.
  const schedule =
    care.schedule?.action === "reschedule" &&
    gone.length > 0 &&
    gone.length === care.options.length
      ? null
      : care.schedule;
  const pendingChoice = schedule?.decision === "pending";
  const pickedOptions = care.options.filter(
    (option) =>
      option.eligible && (pendingChoice || picked.includes(option.id)),
  );
  const sum = (key: "refund_minor" | "paid_minor") =>
    pickedOptions.reduce((total, option) => total + option[key], 0);
  const amount = sum("refund_minor");
  const kept = sum("paid_minor") - amount;
  const count = pickedOptions.length;
  const tickets = count === 1 ? "1 ticket" : `${count} tickets`;
  const labels = (options: Care["options"]) =>
    listed(options.map(({ label }) => label));
  const waiting = pickedOptions.flatMap((option) => offers[option.id] ?? []);

  // Buttons go away when they have done their work. Then the reading goes on
  // from what came in their place, not from the top of the page.
  const place = [
    confirming,
    schedule?.decision,
    ...care.refunds.map(({ state }) => state),
  ].join();
  const lastPlace = useRef(place);
  useEffect(() => {
    if (lastPlace.current === place) return;
    lastPlace.current = place;
    if (confirming) {
      question.current?.focus({ preventScroll: true });
      // The amounts and the buttons under the question belong in view with it.
      question.current?.scrollIntoView({ block: "center" });
    } else if (document.activeElement === document.body)
      (review.current ?? title.current)?.focus();
  }, [confirming, place]);

  const row = "flex items-baseline justify-between gap-4";
  return (
    <section className="panel space-y-6" aria-labelledby="booking-options">
      <h2
        id="booking-options"
        ref={title}
        tabIndex={-1}
        className="text-3xl outline-none"
      >
        Changes and refunds
      </h2>
      {schedule && (
        <Notice
          tone={
            schedule.action === "cancel"
              ? "danger"
              : pendingChoice
                ? "warning"
                : "info"
          }
        >
          <h3 className="text-xl">
            {schedule.action === "cancel"
              ? "Session canceled"
              : "Session rescheduled"}
          </h3>
          <p lang={textLang(schedule.reason)} className="text-base">
            {schedule.reason}
          </p>
          <dl className="grid gap-x-6 gap-y-1 pt-2 sm:grid-cols-[auto_1fr]">
            <dt>Original schedule</dt>
            <dd className="line-through">
              {dhakaDate(schedule.old_start)} (Asia/Dhaka)
            </dd>
            {schedule.new_start && (
              <>
                <dt>Revised schedule</dt>
                <dd className="font-semibold">
                  {dhakaDate(schedule.new_start)} (Asia/Dhaka)
                </dd>
              </>
            )}
          </dl>
          {schedule.decision && (
            <p className="pt-1 font-semibold">{decisions[schedule.decision]}</p>
          )}
          {pendingChoice && count > 0 && gone.length > 0 && (
            <p>
              Your answer is about {labels(pickedOptions)} only. You passed on{" "}
              {labels(gone)}, and{" "}
              {gone.length === 1 ? "that ticket has" : "those tickets have"}{" "}
              moved to the new date already.
            </p>
          )}
          {schedule.decision === "accepted" && (
            <p>
              Your tickets have new codes since the change. Copies you
              downloaded before it no longer work.
            </p>
          )}
        </Notice>
      )}
      {pendingChoice && (
        <div className="space-y-3">
          <h3 className="text-xl">Keep your tickets</h3>
          <p>
            You keep the same places on the new date. Your tickets get new
            codes, so download them again.
          </p>
          <Button
            size="lg"
            disabled={busy || confirming}
            onClick={() =>
              run({ action: "accept", change_id: care.schedule?.id })
            }
          >
            Accept revised session
          </Button>
        </div>
      )}
      <div className="space-y-4">
        {pendingChoice && <h3 className="text-xl">Or get your money back</h3>}
        {care.mode === "voluntary" &&
          care.terms?.cutoff_hours !== undefined && (
            <p>
              {care.terms.demo_default ? "Demo default refund policy. " : ""}
              {policyTerms({
                cutoff_hours: care.terms.cutoff_hours,
                refund_percent: care.terms.refund_percent,
              })}
              {care.terms.review_note && <> {care.terms.review_note}</>}
            </p>
          )}
        {care.mode !== "voluntary" && (
          <p>
            Unused admissions qualify for the full amount paid.
            {care.mode === "organizer_cancel" &&
              gone.some(({ eligible }) => eligible) && (
                <>
                  {" "}
                  That includes {labels(gone.filter((o) => o.eligible))}, which
                  you passed on. You paid, so the money goes back to you.
                </>
              )}
          </p>
        )}
        {care.mode === "voluntary" &&
          care.legacy_needed &&
          care.legacy_state !== "approved" && (
            <div className="space-y-3">
              <p>
                This booking predates refund policy snapshots.{" "}
                {care.legacy_state
                  ? `Review ${care.legacy_state}.`
                  : "Request a policy review to establish its terms."}
              </p>
              {care.legacy_note && <p>{care.legacy_note}</p>}
              {!care.legacy_state && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => run({ action: "legacy_review" })}
                >
                  Request policy review
                </Button>
              )}
            </div>
          )}
        {care.options.length > 0 && (
          <fieldset disabled={busy || confirming} className="space-y-2">
            <legend className="mb-2 font-medium">
              {pendingChoice
                ? "Admissions included when declining"
                : care.mode === "organizer_cancel"
                  ? "Select admissions to refund"
                  : "Select admissions to cancel"}
            </legend>
            {care.options.map((option) => (
              <label
                key={option.id}
                className="flex min-h-14 items-center gap-4 rounded-lg border border-input px-4 py-3 has-checked:border-primary has-disabled:border-border"
              >
                <Checkbox
                  disabled={!option.eligible || pendingChoice}
                  checked={
                    option.eligible &&
                    (pendingChoice || picked.includes(option.id))
                  }
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setPicked((previous) =>
                      checked
                        ? [...previous, option.id]
                        : previous.filter((id) => id !== option.id),
                    );
                  }}
                />
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
                  <span
                    lang={textLang(option.label)}
                    className="font-medium break-words"
                  >
                    {option.label}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {option.eligible
                      ? option.refund_minor === option.paid_minor
                        ? `${bdt(option.refund_minor)} back`
                        : `${bdt(option.refund_minor)} back of ${bdt(option.paid_minor)}`
                      : option.reason}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {count > 0 && (
          <div className="space-y-4">
            {confirming && (
              <div className="space-y-3 border-t pt-5">
                <h3
                  ref={question}
                  tabIndex={-1}
                  className="text-2xl outline-none"
                >
                  {pendingChoice
                    ? `Decline the new date and refund ${tickets}?`
                    : care.mode === "organizer_cancel"
                      ? `Refund ${tickets}?`
                      : `Cancel ${tickets}?`}
                </h3>
                <dl className="max-w-md space-y-1 tabular-nums">
                  <div className={row}>
                    <dt>You paid</dt>
                    <dd>{bdt(sum("paid_minor"))}</dd>
                  </div>
                  {kept > 0 && (
                    <div className={row}>
                      <dt>Not refunded</dt>
                      <dd>−{bdt(kept)}</dd>
                    </div>
                  )}
                  <div className={`${row} text-lg font-semibold`}>
                    <dt>You get back</dt>
                    <dd>{bdt(amount)}</dd>
                  </div>
                </dl>
                <p>{consequences[care.mode]}</p>
                {waiting.length > 0 && (
                  <p className="break-words">
                    {waiting.length === 1 ? "Your offer" : "Your offers"} to{" "}
                    {listed([...new Set(waiting)])}{" "}
                    {waiting.length === 1 ? "ends" : "end"} too.
                  </p>
                )}
              </div>
            )}
            <p className="font-medium">
              {reasons[care.mode]} · {count} selected · {bdt(amount)} refund
            </p>
            {confirming ? (
              <div className="flex flex-wrap gap-3">
                <Button
                  size="lg"
                  variant="destructive"
                  disabled={busy}
                  onClick={() =>
                    refund(pickedOptions, () => {
                      setConfirming(false);
                      setPicked([]);
                    })
                  }
                >
                  {pendingChoice
                    ? "Confirm decline and refund"
                    : "Confirm cancellation"}
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Go back
                </Button>
              </div>
            ) : (
              <Button
                ref={review}
                size="lg"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                {pendingChoice
                  ? "Decline and review refund"
                  : "Review cancellation"}
              </Button>
            )}
          </div>
        )}
      </div>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      {care.refunds.length > 0 && (
        <div className="space-y-5 border-t pt-6">
          <h3 className="text-xl">Refund history</h3>
          {care.refunds.map((refund) => {
            const [tone, text] = refundStates[refund.state];
            return (
              <article key={refund.id} className="space-y-2">
                <Badge variant={tone} className="text-sm whitespace-normal">
                  <p className="first-letter:uppercase">
                    {refund.state} · {bdt(refund.amount_minor)} ·{" "}
                    {refund.items.length}{" "}
                    {refund.items.length === 1 ? "admission" : "admissions"}
                  </p>
                </Badge>
                <p>
                  {text}
                  {refund.state === "failed" &&
                    (refund.reason === "voluntary"
                      ? " Your tickets work again, and you can ask once more."
                      : " Please ask for it again above.")}
                </p>
                <p className="subtle">
                  {reasons[refund.reason]} · {dhakaDate(refund.created_at)}{" "}
                  (Asia/Dhaka)
                </p>
                <ol className="space-y-1 border-l-2 pl-4">
                  {refund.history.map((entry) => (
                    <li key={entry.id} className="subtle break-words">
                      <span className="capitalize">{entry.state}</span> ·{" "}
                      {dhakaDate(entry.created_at)}
                      {entry.provider_reference && (
                        <span className="break-all">
                          {" "}
                          · {entry.provider_reference}
                        </span>
                      )}
                      {entry.detail && ` · ${entry.detail}`}
                    </li>
                  ))}
                </ol>
                {demo &&
                  refund.state === "processing" &&
                  refund.provider === "demo" && (
                    <div className="space-y-2 pt-2">
                      <p className="text-sm font-medium">
                        This refund is a demo, so you decide how it ends.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(["succeeded", "failed", "uncertain"] as const).map(
                          (outcome) => (
                            <Button
                              key={outcome}
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                run({
                                  action: "demo",
                                  refund_id: refund.id,
                                  outcome,
                                })
                              }
                            >
                              Simulate{" "}
                              {outcome === "succeeded"
                                ? "success"
                                : outcome === "failed"
                                  ? "failure"
                                  : "uncertainty"}
                            </Button>
                          ),
                        )}
                      </div>
                    </div>
                  )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
