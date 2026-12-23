import type { TicketCard } from "@/components/ticket-cards";
import { TicketPage } from "@/components/ticket-page";
import { listed } from "@/lib/best-seats";
import { textLang, type EventLook } from "@/lib/events";
import { givenTickets } from "@/lib/my-tickets";

/** What somebody was given for one session. They did not pay, so there is
    nothing here about money but who gets it back. */
export function GivenTicketsView({
  cards,
  event,
}: {
  cards: TicketCard[];
  event: EventLook | null;
}) {
  const [given] = givenTickets(cards.map(({ ticket }) => ticket));
  const names = listed(given.from);
  return (
    <TicketPage
      cards={cards}
      event={event}
      about={
        <p className="mt-2 break-words">
          {names ? (
            <>
              From{" "}
              <span lang={textLang(names)} className="font-medium">
                {names}
              </span>
            </>
          ) : (
            "Given to you"
          )}
        </p>
      }
      after={
        <p className="subtle">
          {cards.length === 1
            ? "Refunds go to the person who bought the ticket."
            : "Refunds go to the person who bought the tickets."}
        </p>
      }
    />
  );
}
