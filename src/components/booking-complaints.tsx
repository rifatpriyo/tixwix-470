"use client";

import { useEffect, useRef } from "react";
import { ComplaintBadge, ComplaintTalk } from "@/components/complaint-talk";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import { WordsForm } from "@/components/words-form";
import { mostWords, topics, type BuyerComplaint } from "@/lib/complaints";
import { dhakaDate } from "@/lib/events";

type Acted = React.RefObject<boolean>;

function Case({ one, actedRef }: { one: BuyerComplaint; actedRef: Acted }) {
  const { run, busy, error, fields } = usePostPurchaseAction(
    `/api/complaints/${one.id}`,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  // The buttons go away with the state they belong to, and so does the form that
  // made this case. The focus moves to what is there now.
  useEffect(() => {
    if (actedRef.current && document.activeElement === document.body)
      heading.current?.focus();
    actedRef.current = false;
  }, [actedRef, one.state]);
  const act = (input: object) => run(input, () => (actedRef.current = true));
  const passOn = (
    <Button
      type="button"
      variant="outline"
      className="needs-script"
      disabled={busy}
      onClick={() => void act({ action: "pass_on" })}
    >
      Pass on to TixWix
    </Button>
  );
  return (
    <Card asChild>
      <li className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 ref={heading} tabIndex={-1} className="text-xl outline-none">
            Case {one.number}
          </h3>
          <ComplaintBadge one={one} reader="buyer" />
          <p className="subtle w-full">{topics[one.topic]}</p>
        </div>
        <ComplaintTalk one={one} reader="buyer" />
        {error && !fields && (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        )}
        {one.state === "answered" && (
          <>
            <WordsForm
              id={`reply-${one.id}`}
              label="Your reply"
              missing="Write a reply."
              most={mostWords}
              error={fields?.body}
              busy={busy}
              onSend={(body) => void act({ action: "reply", body })}
            >
              <Button variant="outline">Send reply</Button>
            </WordsForm>
            <div className="space-y-3 border-t pt-5">
              <p className="subtle">
                Mark it as solved, or let an administrator of TixWix decide. You
                cannot take either of them back.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  className="needs-script"
                  disabled={busy}
                  onClick={() => void act({ action: "solve" })}
                >
                  It is solved
                </Button>
                {passOn}
              </div>
            </div>
          </>
        )}
        {one.state === "open" &&
          (one.may_pass_on ? (
            <div className="space-y-3">
              <p className="subtle">
                The organizer has not answered. An administrator of TixWix can
                decide instead.
              </p>
              {passOn}
            </div>
          ) : (
            <p className="subtle">
              Without an answer by {dhakaDate(one.pass_on_from)} (Asia/Dhaka),
              you can pass this on to TixWix.
            </p>
          ))}
        <p role="status" className="sr-only">
          {busy && "Saving…"}
        </p>
      </li>
    </Card>
  );
}

/** Reporting a problem with a booking, and what became of it. */
export function BookingComplaints({
  booking,
  complaints,
}: {
  booking: string;
  complaints: BuyerComplaint[];
}) {
  const { run, busy, error, fields } = usePostPurchaseAction(
    `/api/reservations/${booking}/complaints`,
  );
  const actedRef = useRef(false);
  const open = complaints.some(
    ({ state }) => state !== "solved" && state !== "closed",
  );
  return (
    <section
      id="complaints"
      aria-labelledby="complaints-title"
      className="max-w-3xl scroll-mt-24"
    >
      <h2 id="complaints-title" className="text-2xl">
        A problem with this booking
      </h2>
      {complaints.length > 0 && (
        <ul className="mt-5 grid gap-4">
          {complaints.map((one) => (
            <Case key={one.id} one={one} actedRef={actedRef} />
          ))}
        </ul>
      )}
      {!open && (
        <div className="mt-5 space-y-4">
          {error && !fields && (
            <Notice tone="danger" role="alert">
              {error}
            </Notice>
          )}
          <WordsForm
            id="complaint-words"
            label="What went wrong?"
            missing="Write what went wrong."
            most={mostWords}
            hint="The organizer reads this and answers here. To get money back, use the refund options of this booking."
            error={fields?.body}
            busy={busy}
            before={
              <div className="space-y-2">
                <Label htmlFor="complaint-topic">What is it about?</Label>
                <Select id="complaint-topic" name="topic" className="max-w-xs">
                  {Object.entries(topics).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
            }
            onSend={(body, form) =>
              void run(
                { topic: form.get("topic"), body },
                () => (actedRef.current = true),
              )
            }
          >
            <Button variant="outline">Report the problem</Button>
          </WordsForm>
          <p role="status" className="sr-only">
            {busy && "Sending…"}
          </p>
        </div>
      )}
    </section>
  );
}
