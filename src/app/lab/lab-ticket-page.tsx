"use client";

import { useEffect, useRef, useState } from "react";
import { BookingTicketsView } from "@/components/screens/booking-tickets-view";
import { GivenTicketsView } from "@/components/screens/given-tickets-view";
import type { TicketCard } from "@/components/ticket-cards";
import type { EventLook } from "@/lib/events";
import type { BookingCare } from "@/lib/post-purchase";
import type { Transfer } from "@/lib/transfers";

/** A ticket after an answer about its offer, as the database would show it. */
function after(card: TicketCard, transfer: Transfer): TicketCard {
  const { ticket } = card;
  const sending = ticket.transfer;
  const { id, to_email, expires_at, state } = transfer;
  if (!sending) return card;
  if (state === "pending")
    return ticket.id.slice(-12) === id.slice(-12)
      ? {
          ...card,
          ticket: {
            ...ticket,
            transfer: { ...sending, offer: { id, to_email, expires_at } },
          },
        }
      : card;
  if (sending.offer?.id !== id) return card;
  const gone = state === "accepted";
  return {
    qr: gone ? null : card.qr,
    ticket: {
      ...ticket,
      status: gone ? "passed_on" : ticket.status,
      transfer: {
        ...sending,
        offer: null,
        passed_to: gone ? sending.offer.to_email : null,
      },
    },
  };
}

/** The ticket page with buttons that work. LabFrame answers them and says what
    came of it. */
export function LabTicketPage({
  id,
  first,
  care,
  event,
  send,
}: {
  /** Null for tickets that this person did not buy. */
  id: string | null;
  first: TicketCard[];
  care: BookingCare | null;
  event: EventLook;
  send?: string;
}) {
  const [cards, setCards] = useState(first);
  useEffect(() => {
    const next = (e: Event) =>
      setCards((now) =>
        now.map((card) => after(card, (e as CustomEvent<Transfer>).detail)),
      );
    window.addEventListener("lab:transfer", next);
    return () => window.removeEventListener("lab:transfer", next);
  }, []);
  const started = useRef(false);
  useEffect(() => {
    if (send === undefined || started.current) return;
    started.current = true;
    document
      .querySelector<HTMLElement>("[aria-label='Send ticket 1']")
      ?.click();
    // The dialog is there after the click has been drawn.
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLInputElement>(
        "[role=dialog] input[type=email]",
      );
      if (!field || !send) return;
      field.value = send;
      field.form!.requestSubmit();
    });
  }, [send]);
  return id === null ? (
    <GivenTicketsView cards={cards} event={event} />
  ) : (
    <BookingTicketsView
      id={id}
      cards={cards}
      care={care}
      event={event}
      demo
      method="card_4242"
    />
  );
}
