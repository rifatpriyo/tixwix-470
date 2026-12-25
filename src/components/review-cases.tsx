"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { described, FieldHelp } from "@/components/field";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Stars } from "@/components/stars";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { WrittenText } from "@/components/written-text";
import { dhakaDate, textLang } from "@/lib/events";
import {
  authorName,
  changedSinceDecision,
  characters,
  mostNote,
  reasons,
  type Decision,
  type RatingCase,
} from "@/lib/ratings";

const did: Record<Decision, string> = {
  keep: "Kept",
  hide: "Hidden",
  restore: "Shown again",
};

function Reports({ one }: { one: RatingCase }) {
  if (!one.reports.length) return null;
  return (
    <div>
      <h3 className="font-sans text-sm font-semibold">
        {one.reports.length === 1
          ? "Reported once"
          : `Reported ${one.reports.length} times`}
      </h3>
      <ul className="mt-1 space-y-2 text-sm">
        {one.reports.map((report, index) => (
          <li key={index}>
            <p>
              {reasons[report.reason]}{" "}
              <span className="text-muted-foreground tabular-nums">
                {dhakaDate(report.created_at)}
              </span>
            </p>
            {Date.parse(report.created_at) < Date.parse(one.updated_at) && (
              <p className="text-muted-foreground">
                The author changed the review after this report.
              </p>
            )}
            {report.note && <WrittenText>{report.note}</WrittenText>}
          </li>
        ))}
      </ul>
    </div>
  );
}
function Decisions({ decisions }: Pick<RatingCase, "decisions">) {
  if (!decisions.length) return null;
  return (
    <div>
      <h3 className="font-sans text-sm font-semibold">Decided before</h3>
      <ol className="mt-1 space-y-3 text-sm">
        {decisions.map((decision, index) => (
          <li key={index} className="border-l-2 border-input pl-3">
            <p>
              {did[decision.action]}{" "}
              <span className="text-muted-foreground tabular-nums">
                {dhakaDate(decision.created_at)}
              </span>
            </p>
            {decision.note && (
              <WrittenText>{`Reason: ${decision.note}`}</WrittenText>
            )}
            <p className="mt-1 text-muted-foreground">The review was then:</p>
            <Stars value={decision.stars} />
            <WrittenText className="text-muted-foreground">
              {decision.body || "No text"}
            </WrittenText>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Case({
  one,
  onDone,
  onRefused,
}: {
  one: RatingCase;
  onDone: (one: RatingCase, action: Decision) => void;
  onRefused: (one: RatingCase, error: string) => void;
}) {
  const { run, busy, sending, error, fields } = usePostPurchaseAction<{
    case: RatingCase;
  }>(`/api/admin/reviews/${one.id}`);
  const [note, setNote] = useState("");
  const [wrong, setWrong] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const reason = useRef<HTMLTextAreaElement>(null);
  const name = authorName(one.name);
  const hidden = one.hidden_reason !== null;
  // What the administrator reads can be new now, so the reading starts again.
  // The reason that was typed stays.
  useEffect(() => {
    if (!error || sending) return;
    if (!fields) heading.current?.focus();
    onRefused(one, error);
    // Only when an answer comes, not when the page has the newer review.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, sending]);

  function decide(action: Decision) {
    const problem =
      action !== "hide"
        ? ""
        : !note.trim()
          ? "Write a reason that the author can read."
          : characters(note) > mostNote
            ? `Write at most ${mostNote} characters.`
            : "";
    setWrong(problem);
    if (problem) return reason.current?.focus();
    void run(
      {
        version: one.version,
        action,
        note: action === "hide" ? note : "",
      },
      () => onDone(one, action),
    );
  }
  const what = (
    <span className="sr-only">
      {" "}
      the review by {name} of {one.event_title}
    </span>
  );
  const field = `reason-${one.id}`;
  const problems = wrong ? [wrong] : fields?.note;
  return (
    <Card asChild>
      <li className="grid gap-x-10 gap-y-6 p-5 sm:p-6 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <div>
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-xl wrap-anywhere outline-none"
            >
              <span lang={textLang(one.event_title)}>{one.event_title}</span>
            </h2>
            <Link
              href={`/admin/events/${one.event_id}`}
              className="text-link inline-flex min-h-9 items-center text-sm"
            >
              See the event
              <span className="sr-only"> {one.event_title}</span>
            </Link>
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Stars value={one.stars} />
              <span
                dir="auto"
                lang={textLang(name)}
                className="font-semibold wrap-anywhere"
              >
                {name}
              </span>
              {hidden && <Badge variant="secondary">Hidden</Badge>}
            </div>
            {one.body ? (
              <WrittenText>{one.body}</WrittenText>
            ) : (
              <p className="subtle">No text, only stars.</p>
            )}
            <p className="subtle tabular-nums">
              Written {dhakaDate(one.created_at)}
              {one.updated_at !== one.created_at &&
                `, changed ${dhakaDate(one.updated_at)}`}{" "}
              (Asia/Dhaka)
            </p>
          </div>
          {changedSinceDecision(one) && (
            <Notice tone="warning">
              {hidden
                ? "The author changed this review after it was hidden. It is still hidden."
                : "The author changed this review after the last decision."}
            </Notice>
          )}
          {hidden && (
            <div className="text-sm">
              <h3 className="font-sans text-sm font-semibold">
                What the author reads
              </h3>
              <WrittenText>{one.hidden_reason!}</WrittenText>
            </div>
          )}
          <Reports one={one} />
          <Decisions decisions={one.decisions} />
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <legend className="sr-only">Decision</legend>
          {error && !fields && (
            <Notice tone="danger" role="alert">
              {error}
            </Notice>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => decide(hidden ? "restore" : "keep")}
          >
            {hidden ? "Show again" : "Keep"}
            {what}
          </Button>
          {(!hidden || one.waiting) && (
            <div className="space-y-2 border-t pt-4">
              <Label htmlFor={field}>Reason for hiding it</Label>
              <Textarea
                ref={reason}
                id={field}
                name="note"
                rows={3}
                dir="auto"
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setWrong("");
                }}
                {...described(field, problems, true)}
              />
              <FieldHelp
                id={field}
                error={problems}
                hint="The author will read this."
              />
              <Button
                type="button"
                variant="destructive"
                className="mt-2"
                onClick={() => decide("hide")}
              >
                Hide
                {what}
              </Button>
            </div>
          )}
          <p role="status" className="sr-only">
            {busy && "Saving…"}
          </p>
        </fieldset>
      </li>
    </Card>
  );
}

const done: Record<Decision, string> = {
  keep: "stays on the page. These words are not listed again.",
  hide: "is hidden. The author can read why.",
  restore: "is on the page again.",
};
/** The reviews that an administrator decides about. A case goes away once it is
    decided, and what happened to it stands above the others. */
export function ReviewCases({ cases }: { cases: RatingCase[] }) {
  const [last, setLast] = useState<{ one: RatingCase; words: string } | null>(
    null,
  );
  const note = useRef<HTMLParagraphElement>(null);
  const gone = last && !cases.some(({ id }) => id === last.one.id);
  useEffect(() => {
    // Only somebody whose button has just gone is led here.
    if (gone && document.activeElement === document.body) note.current?.focus();
  }, [gone, last]);
  return (
    <>
      {gone && (
        <p
          ref={note}
          tabIndex={-1}
          className="mb-4 max-w-prose wrap-anywhere outline-none"
        >
          The review by{" "}
          <span lang={textLang(authorName(last.one.name))}>
            {authorName(last.one.name)}
          </span>{" "}
          {last.words}
        </p>
      )}
      <ul className="grid gap-4">
        {cases.map((one) => (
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
