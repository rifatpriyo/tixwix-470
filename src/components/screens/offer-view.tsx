"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EventPoster } from "@/components/event-poster";
import { OfferActions } from "@/components/offer-actions";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { StubCard } from "@/components/ui/stub-card";
import {
  dhakaDate,
  dhakaDay,
  dhakaTime,
  textLang,
  type EventLook,
} from "@/lib/events";
import {
  answered,
  ticketName,
  type Transfer,
  type TransferAction,
} from "@/lib/transfers";
import { cn } from "@/lib/utils";

/** What happened, and what it means, for the person who reads it. */
function words({
  role,
  state,
  from_name,
  to_email,
  ticket_id,
}: Transfer): [title: React.ReactNode, text: React.ReactNode] {
  const closed = "This ticket can no longer change hands";
  const why = "It was used or refunded, or its session changed.";
  if (role === "sender") {
    // They may have given it to somebody else since.
    const still = ticket_id && " The ticket is still yours.";
    switch (state) {
      case "pending":
        return [`Waiting for ${to_email}`, null];
      case "accepted":
        return [
          "Your ticket was accepted",
          ticket_id
            ? `${to_email} accepted it, and it has come back to you since. It has a new code.`
            : `${to_email} has it now, and your old code no longer works.`,
        ];
      case "declined":
        return ["They said no", <>They do not want the ticket.{still}</>];
      case "canceled":
        return [
          "You took the offer back",
          <>Nobody can accept it now.{still}</>,
        ];
      case "expired":
        return [
          "Nobody accepted it in time",
          <>
            The offer ran out.{still}
            {ticket_id && " You can offer it again from the ticket."}
          </>,
        ];
      case "closed":
        return [closed, why];
    }
  }
  const lang = textLang(from_name ?? "");
  const Sender = from_name ? <span lang={lang}>{from_name}</span> : "Someone";
  const sender = from_name ? Sender : "the person who sent it";
  switch (state) {
    case "pending":
      return [<>{Sender} wants to give you a ticket</>, null];
    case "accepted":
      return ticket_id
        ? [
            "The ticket is yours",
            "It has a new code that only you can see. Show it at the door.",
          ]
        : [
            "You accepted this ticket",
            "You do not have it any more, because you passed it on.",
          ];
    case "declined":
      return [
        "You said no to this ticket",
        <>If you change your mind, ask {sender} to offer it again.</>,
      ];
    case "canceled":
      return [
        from_name ? (
          <>{Sender} took the offer back</>
        ) : (
          "The offer was taken back"
        ),
        <>You cannot accept it any more. Ask {sender} if you still want it.</>,
      ];
    case "expired":
      return [
        "This offer ran out",
        <>Ask {sender} to offer it to you again.</>,
      ];
    case "closed":
      return [
        closed,
        <>
          {why} Ask {sender} about it.
        </>,
      ];
  }
}

/** The ticket that is offered. Its code is never here. */
function OfferedTicket({
  offer,
  event,
  className,
}: {
  offer: Transfer;
  event: EventLook | null;
  className?: string;
}) {
  const { role, state, ticket_id, from_name, to_email } = offer;
  const mine = role === "recipient";
  return (
    <StubCard
      className={className}
      tail={
        <div className="grid gap-4">
          {(!mine || from_name) && (
            <p className="min-w-0 break-words">
              {mine ? "From " : "Sent to "}
              <span
                lang={textLang(mine ? from_name! : to_email)}
                className="font-medium"
              >
                {mine ? from_name : to_email}
              </span>
            </p>
          )}
          {ticket_id ? (
            <Link
              href={`/tickets/${ticket_id}`}
              className={buttonVariants({
                size: "lg",
                variant: mine && state === "accepted" ? "default" : "outline",
                className: "w-full",
              })}
            >
              Show my ticket
            </Link>
          ) : (
            event && (
              <Link
                href={`/events/${event.slug}`}
                className="text-link inline-flex min-h-11 items-center justify-self-start"
              >
                See the event
              </Link>
            )
          )}
        </div>
      }
    >
      <div className="flex gap-4">
        {event && (
          <EventPoster
            event={event}
            sizes="96px"
            className="w-24 shrink-0 self-start"
          />
        )}
        <div className="min-w-0">
          <p
            lang={textLang(offer.event_title)}
            className="font-semibold break-words text-event"
          >
            {offer.event_title}
          </p>
          <h2
            lang={textLang(ticketName(offer))}
            className="mt-1 text-3xl break-words"
          >
            {offer.is_numbered ? offer.label : offer.category_name}
          </h2>
          <p className="mt-1 font-medium break-words">
            {offer.is_numbered
              ? offer.category_name
              : `Admission ${offer.admission_number}`}
          </p>
          <p className="mt-3 text-sm font-medium tabular-nums">
            {dhakaDay(offer.starts_at)}, {dhakaTime(offer.starts_at)}{" "}
            <span className="font-normal text-muted-foreground">
              (Asia/Dhaka)
            </span>
          </p>
          <p lang={textLang(offer.venue_name)} className="subtle break-words">
            {offer.venue_name}
          </p>
        </div>
      </div>
    </StubCard>
  );
}

/** One offer, for the person who made it and for the one it was made to. */
export function OfferView({
  transfer,
  event,
}: {
  transfer: Transfer;
  /** Null when the event is no longer public. */
  event: EventLook | null;
}) {
  const { run, busy, error } = usePostPurchaseAction<{ transfer: Transfer }>(
    `/api/transfers/${transfer.id}`,
  );
  /** The answer to a button here, until the page has it too. */
  const [answer, setAnswer] = useState<Transfer | null>(null);
  const [asked, setAsked] = useState<TransferAction | null>(null);
  const offer = transfer.state === "pending" && answer ? answer : transfer;
  const { state, role, ticket_id } = offer;
  const late = !!asked && state !== "pending" && state !== answered[asked];
  const received = asked === "accept" && state === "accepted" && !!ticket_id;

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

  const respond = (action: TransferAction) => {
    pressed.current = document.activeElement;
    void run({ action }, ({ transfer: now }) => {
      if (!now) return;
      setAsked(action);
      setAnswer(now);
    });
  };
  const [heading, text] = words(offer);
  const until = (
    <span className="tabular-nums">
      {dhakaDate(offer.expires_at)} (Asia/Dhaka)
    </span>
  );
  return (
    <div className="page" data-category={event?.category}>
      <h1
        ref={title}
        tabIndex={-1}
        className="page-title break-words outline-none"
      >
        {heading}
      </h1>
      {late && <p className="mt-4 font-medium">Your answer came too late.</p>}
      {text && <p className="mt-4 max-w-2xl break-words">{text}</p>}
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
        <OfferedTicket
          offer={offer}
          event={event}
          className={cn("min-w-0", received && "ticket-out")}
        />
        {(state === "pending" || error) && (
          <section aria-label="The offer" className="min-w-0 space-y-5">
            {state === "pending" && role === "recipient" && (
              <>
                <p>You can accept it until {until}.</p>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    When you accept, the ticket is yours. You get a new code
                    that only you can see, and the old one stops working.
                  </li>
                  <li>Refunds go to the person who bought the ticket.</li>
                </ul>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Button
                    size="lg"
                    className="needs-script"
                    disabled={busy}
                    onClick={() => respond("accept")}
                  >
                    Accept ticket
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    className="needs-script"
                    disabled={busy}
                    onClick={() => respond("decline")}
                  >
                    Decline
                  </Button>
                </div>
              </>
            )}
            {state === "pending" && role === "sender" && (
              <>
                <p>
                  They can accept it until {until}. Your code works until they
                  do.
                </p>
                <p className="font-medium">
                  TixWix does not send emails yet, so send them the link
                  yourself. Only an account with this address can open it.
                </p>
                <OfferActions
                  offer={offer}
                  event_title={offer.event_title}
                  busy={busy}
                  onTakeBack={() => respond("cancel")}
                />
              </>
            )}
            {error && (
              <Notice tone="danger" role="alert">
                {error}
              </Notice>
            )}
          </section>
        )}
      </div>
      {state !== "pending" && (
        <Link href="/dashboard/tickets" className="text-link mt-8 inline-block">
          My tickets
        </Link>
      )}
    </div>
  );
}
