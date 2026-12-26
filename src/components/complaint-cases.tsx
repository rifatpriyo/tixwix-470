"use client";

import { useEffect, useRef, useState } from "react";
import {
  ComplaintBadge,
  ComplaintTalk,
  type Reader,
} from "@/components/complaint-talk";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { WordsForm } from "@/components/words-form";
import {
  mostNote,
  mostWords,
  topics,
  type AdminComplaint,
  type HostComplaint,
} from "@/lib/complaints";
import { dhakaDate, textLang } from "@/lib/events";

/** One case: what it is about on the left, what to do about it on the right. */
function Case({
  one,
  reader,
  heading,
  children,
}: {
  one: HostComplaint;
  reader: Reader;
  heading?: React.Ref<HTMLHeadingElement>;
  children?: React.ReactNode;
}) {
  const buyer = one.buyer_name || "a customer without a name";
  return (
    <Card asChild>
      <li className="grid gap-x-10 gap-y-6 p-5 sm:p-6 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 ref={heading} tabIndex={-1} className="text-xl outline-none">
                Case {one.number}
              </h2>
              <ComplaintBadge one={one} reader={reader} />
            </div>
            <p className="mt-2 font-medium wrap-anywhere">
              <span lang={textLang(one.event_title)}>{one.event_title}</span>
              <span className="subtle block font-normal tabular-nums">
                {dhakaDate(one.starts_at)} (Asia/Dhaka)
              </span>
            </p>
            <p className="subtle wrap-anywhere">
              {topics[one.topic]}, from{" "}
              <span dir="auto" lang={textLang(buyer)}>
                {buyer}
              </span>
            </p>
          </div>
          <ComplaintTalk one={one} reader={reader} buyer={one.buyer_name} />
        </div>
        {children && <div className="min-w-0 space-y-4">{children}</div>}
      </li>
    </Card>
  );
}

function HostCase({ one }: { one: HostComplaint }) {
  const { run, busy, error, fields } = usePostPurchaseAction(
    `/api/host/complaints/${one.id}`,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const answered = useRef(false);
  // The form goes away with the answer.
  useEffect(() => {
    if (answered.current && document.activeElement === document.body)
      heading.current?.focus();
    answered.current = false;
  }, [one.state]);
  return (
    <Case one={one} reader="host" heading={heading}>
      {one.state === "open" && (
        <>
          {error && !fields && (
            <Notice tone="danger" role="alert">
              {error}
            </Notice>
          )}
          <WordsForm
            id={`answer-${one.id}`}
            label="Your answer"
            missing="Write an answer."
            most={mostWords}
            hint="The customer can pass a case on to TixWix when there is no answer for 3 days."
            error={fields?.body}
            busy={busy}
            onSend={(body) =>
              void run({ body }, () => {
                answered.current = true;
              })
            }
          >
            <Button>
              Send answer
              <span className="sr-only"> to case {one.number}</span>
            </Button>
          </WordsForm>
          <p role="status" className="sr-only">
            {busy && "Sending…"}
          </p>
        </>
      )}
    </Case>
  );
}

export function HostComplaints({
  complaints,
}: {
  complaints: HostComplaint[];
}) {
  return (
    <ul className="grid gap-4">
      {complaints.map((one) => (
        <HostCase key={one.id} one={one} />
      ))}
    </ul>
  );
}

type Done = (one: AdminComplaint, words: string) => void;
function AdminCase({ one, onDone }: { one: AdminComplaint; onDone: Done }) {
  const { run, busy, sending, error, fields } = usePostPurchaseAction(
    `/api/admin/complaints/${one.id}`,
  );
  useEffect(() => {
    if (error && !sending) onDone(one, `was not changed: ${error}`);
    // Only when an answer comes, not when the page has the newer list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, sending]);
  const of = <span className="sr-only"> case {one.number}</span>;
  return (
    <Case one={one} reader="admin">
      <p className="text-sm wrap-anywhere">
        Organizer:{" "}
        <span lang={textLang(one.organizer_name)}>{one.organizer_name}</span>
      </p>
      {one.state !== "passed_on" ? null : one.own ? (
        <Notice>
          This case is about your own event or booking. Another administrator
          has to decide.
        </Notice>
      ) : (
        <>
          {error && !fields && (
            <Notice tone="danger" role="alert">
              {error}
            </Notice>
          )}
          <WordsForm
            id={`note-${one.id}`}
            label="Note"
            missing="Write a note that both sides can read."
            most={mostNote}
            hint="Why you decide this way. The customer and the organizer read it. A closed case never changes."
            error={fields?.note}
            busy={busy}
            onSend={(note, form) =>
              void run({ outcome: form.get("outcome"), note }, () =>
                onDone(one, `was ${form.get("outcome")}.`),
              )
            }
          >
            <Button name="outcome" value="accepted">
              Accept{of}
            </Button>
            <Button name="outcome" value="rejected" variant="outline">
              Reject{of}
            </Button>
          </WordsForm>
          <p role="status" className="sr-only">
            {busy && "Saving…"}
          </p>
        </>
      )}
    </Case>
  );
}

/** A case goes away once it is closed, and what happened to it stands above the
    others. */
export function AdminComplaints({
  complaints,
}: {
  complaints: AdminComplaint[];
}) {
  const [last, setLast] = useState<{ one: AdminComplaint; words: string }>();
  const news = useRef<HTMLParagraphElement>(null);
  const gone = last && !complaints.some(({ id }) => id === last.one.id);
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
          Case {last.one.number} {last.words}
        </p>
      )}
      <ul className="grid gap-4">
        {complaints.map((one) => (
          <AdminCase
            key={one.id}
            one={one}
            onDone={(one, words) => setLast({ one, words })}
          />
        ))}
      </ul>
    </>
  );
}
