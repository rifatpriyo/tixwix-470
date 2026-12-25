"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { mutate } from "@/lib/client-api";
import { dhakaDate } from "@/lib/events";
import { upTo, type Invitation as Invited } from "@/lib/guests";

/** What a guest of a private event finds where everybody else buys tickets:
    first the invitation, and the tickets once it is accepted. */
export function Invitation({
  invitation,
  children,
}: {
  invitation: Invited;
  /** Where the tickets are chosen. */
  children: React.ReactNode;
}) {
  const router = useRouter();
  /** The answer to a button here, until the page has it too. */
  const [answer, setAnswer] = useState<Invited | null>(null);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState("");
  const { state, ticket_limit, reply_by, used } =
    invitation.state === "open" && answer ? answer : invitation;

  // The buttons are gone when their work is done, so the reading goes on from
  // the news. One that did not work gets the focus back.
  const title = useRef<HTMLHeadingElement>(null);
  const pressed = useRef<Element>(null);
  const before = useRef(state);
  useEffect(() => {
    if (before.current !== state) {
      before.current = state;
      if (pressed.current) title.current?.focus();
    } else if (
      !busy &&
      error &&
      document.activeElement === document.body &&
      pressed.current instanceof HTMLElement
    )
      pressed.current.focus();
  }, [state, busy, error]);

  async function respond(action: "accept" | "decline") {
    pressed.current = document.activeElement;
    setBusy(action);
    setError("");
    try {
      const result = await mutate<{ invitation: Invited }>(
        `/api/invitations/${invitation.id}`,
        { action },
      );
      if (result.invitation) {
        setAnswer(result.invitation);
        // After "no" the page belongs to somebody else. It stays until they go.
        if (action === "accept") router.refresh();
      } else setError(result.error ?? "Your answer could not be sent.");
    } catch {
      setError("Could not reach TixWix. Try again.");
    }
    setBusy(null);
  }

  if (state === "accepted")
    return (
      <>
        <Notice tone="success" className="mb-8">
          <h2
            ref={title}
            tabIndex={-1}
            className="font-sans text-base outline-none"
          >
            You accepted the invitation
          </h2>
          <p>
            You can buy {upTo(ticket_limit)}
            {used > 0 &&
              (used < ticket_limit
                ? `. You have ${used} already, so ${ticket_limit - used} ${ticket_limit - used === 1 ? "is" : "are"} left`
                : ", and you have all of them")}
            .
          </p>
        </Notice>
        {children}
      </>
    );
  return (
    <section
      id="tickets"
      aria-labelledby="tickets-title"
      className="rounded-xl border bg-card p-6 sm:p-8"
    >
      <h2
        id="tickets-title"
        ref={title}
        tabIndex={-1}
        className="text-3xl outline-none sm:text-4xl"
      >
        {state === "open" ? "You are invited" : "You declined the invitation"}
      </h2>
      {state === "open" ? (
        <>
          <p className="mt-3 max-w-prose">
            This event is private. Accept to buy {upTo(ticket_limit)}. Reply by{" "}
            <span className="font-medium tabular-nums">
              {dhakaDate(reply_by)} (Asia/Dhaka)
            </span>
            . After that, your places go back to the organizer.
          </p>
          {error && (
            <Notice tone="danger" role="alert" className="mt-5">
              {error}
            </Notice>
          )}
          <div className="needs-script mt-6 flex flex-wrap gap-3">
            <Button disabled={!!busy} onClick={() => void respond("accept")}>
              {busy === "accept" ? "Accepting…" : "Accept invitation"}
            </Button>
            <Button
              variant="outline"
              disabled={!!busy}
              onClick={() => void respond("decline")}
            >
              {busy === "decline" ? "Declining…" : "Decline"}
            </Button>
          </div>
        </>
      ) : (
        <p className="mt-3 max-w-prose">
          The organizer can see your answer, and your places are free for
          somebody else. If you change your mind, ask them to invite you again.
        </p>
      )}
    </section>
  );
}
