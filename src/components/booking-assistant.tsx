"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AssistantPlace } from "@/components/assistant-place";
import {
  consequences,
  refundStates,
  useRefund,
} from "@/components/booking-care";
import { ComplaintBadge } from "@/components/complaint-talk";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import { WordsForm } from "@/components/words-form";
import { useChat } from "@/lib/chat";
import { mostWords, topics, type BuyerComplaint } from "@/lib/complaints";
import { bdt, textLang } from "@/lib/events";
import type { BookingCare, RefundRecord } from "@/lib/post-purchase";

/** Its heading gets the focus when it appears, and when what is under it changes
    because the person did something. */
function Step({
  title,
  now,
  children,
}: {
  title: string;
  now: string;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [now]);
  return (
    <section
      aria-label={title}
      className="space-y-4 rounded-lg border border-input p-5"
    >
      <h3 ref={heading} tabIndex={-1} className="text-xl outline-none">
        {title}
      </h3>
      {children}
    </section>
  );
}

function RefundStep({
  booking,
  care,
  onClose,
}: {
  booking: string;
  care: BookingCare;
  onClose: () => void;
}) {
  const { refund, busy, error } = useRefund(booking, care);
  const [picked, setPicked] = useState<string[]>([]);
  const [done, setDone] = useState<RefundRecord>();
  // The page learns more later, for example that the refund went through.
  const made = done && (care.refunds.find(({ id }) => id === done.id) ?? done);
  // Whoever declines a new date declines it for every ticket they have.
  const all = care.schedule?.decision === "pending";
  const options = care.options.filter(({ eligible }) => eligible);
  const chosen = options.filter(({ id }) => all || picked.includes(id));
  if (made) {
    const [tone, words, name] = refundStates[made.state];
    return (
      <Step title="Your refund" now={made.state}>
        <Badge variant={tone} className="text-sm">
          {name} · {bdt(made.amount_minor)}
        </Badge>
        <p>{words}</p>
        <Button type="button" variant="outline" onClick={onClose}>
          Done
        </Button>
      </Step>
    );
  }
  return (
    <Step title="Get your money back" now="choose">
      {options.length === 0 ? (
        <>
          <p>No ticket of this booking can be refunded now.</p>
          <ul className="subtle list-disc pl-5">
            {care.options.map(({ id, label, reason }) => (
              <li key={id}>
                <span lang={textLang(label)}>{label}</span>: {reason}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <fieldset disabled={busy} className="space-y-1">
            <legend className="mb-1 font-medium">Tickets to refund</legend>
            {options.map(({ id, label, refund_minor }) => (
              <Label key={id} className="flex min-h-11 items-center gap-3">
                <Checkbox
                  checked={all || picked.includes(id)}
                  disabled={all}
                  onChange={({ target }) =>
                    setPicked((before) =>
                      target.checked
                        ? [...before, id]
                        : before.filter((other) => other !== id),
                    )
                  }
                />
                <span lang={textLang(label)}>{label}</span>
                <span className="tabular-nums">{bdt(refund_minor)} back</span>
              </Label>
            ))}
          </fieldset>
          <p className="font-semibold tabular-nums">
            You get back{" "}
            {bdt(chosen.reduce((sum, option) => sum + option.refund_minor, 0))}
          </p>
          <p className="max-w-prose">{consequences[care.mode]}</p>
        </>
      )}
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        {options.length > 0 && (
          <Button
            type="button"
            variant="destructive"
            disabled={busy || !chosen.length}
            onClick={() => refund(chosen, setDone)}
          >
            Confirm refund
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onClose}
        >
          Not now
        </Button>
      </div>
      <p role="status" className="sr-only">
        {busy && "Sending…"}
      </p>
    </Step>
  );
}

function ComplaintStep({
  booking,
  complaints,
  words,
  onClose,
}: {
  booking: string;
  complaints: BuyerComplaint[];
  words: string;
  onClose: () => void;
}) {
  const { run, busy, error, fields } = usePostPurchaseAction<{
    complaint: BuyerComplaint;
  }>(`/api/reservations/${booking}/complaints`);
  const [sent, setSent] = useState<BuyerComplaint>();
  const open =
    sent ??
    complaints.find(({ state }) => state !== "solved" && state !== "closed");
  if (open)
    return (
      <Step title={`Case ${open.number}`} now="open">
        <ComplaintBadge one={open} reader="buyer" />
        <p>
          {sent ? "Your complaint was sent." : "You have an open complaint."}{" "}
          The answer comes under{" "}
          <a href="#complaints" className="text-link">
            A problem with this booking
          </a>
          .
        </p>
        <Button type="button" variant="outline" onClick={onClose}>
          Done
        </Button>
      </Step>
    );
  return (
    <Step title="Write a complaint" now="write">
      {error && !fields && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <WordsForm
        id="assistant-complaint"
        label="What should the organizer know?"
        missing="Write what went wrong."
        most={mostWords}
        initial={words}
        error={fields?.body}
        busy={busy}
        before={
          <div className="space-y-2">
            <Label htmlFor="assistant-topic">Topic of the complaint</Label>
            <Select id="assistant-topic" name="topic" className="max-w-xs">
              {Object.entries(topics).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        }
        onSend={(body, form) =>
          void run({ topic: form.get("topic"), body }, ({ complaint }) =>
            setSent(complaint),
          )
        }
      >
        <Button>Send complaint</Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Not now
        </Button>
      </WordsForm>
      <p role="status" className="sr-only">
        {busy && "Sending…"}
      </p>
    </Step>
  );
}

/** What the chat can do on the page of a booking, shown under its last answer.
    The assistant only suggests a refund or a complaint. The person opens it, sees
    what the database says, and confirms. */
export function BookingAssistant({
  booking,
  slug,
  title,
  care,
  complaints,
}: {
  booking: string;
  slug: string;
  title: string;
  care: BookingCare;
  /** Null on a database without them. */
  complaints: BuyerComplaint[] | null;
}) {
  const [step, setStep] = useState<{
    what: "refund" | "complaint";
    question: string;
  }>();
  const { turns, slot } = useChat();
  const last = turns.at(-1);
  // A new chat starts without the step of the one before.
  if (step && !last) setStep(undefined);
  // The button that was pressed goes away with the step.
  const close = () => {
    setStep(undefined);
    document.getElementById("assistant-question")?.focus();
  };
  return (
    <>
      <AssistantPlace slug={slug} title={title} booking={booking} />
      {slot &&
        last?.booking === booking &&
        createPortal(
          step?.what === "refund" ? (
            <RefundStep booking={booking} care={care} onClose={close} />
          ) : step?.what === "complaint" ? (
            <ComplaintStep
              booking={booking}
              complaints={complaints ?? []}
              words={step.question}
              onClose={close}
            />
          ) : (
            <div className="flex flex-wrap gap-3 empty:hidden">
              {last.suggestion === "refund" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setStep({ what: "refund", question: last.question })
                  }
                >
                  Choose tickets to refund
                </Button>
              )}
              {complaints &&
                (last.suggestion === "complaint" || !last.answer) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setStep({ what: "complaint", question: last.question })
                    }
                  >
                    Write a complaint
                  </Button>
                )}
            </div>
          ),
          slot,
        )}
    </>
  );
}
