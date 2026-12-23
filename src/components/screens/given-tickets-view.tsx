import Link from "next/link";
import type { TicketCard } from "@/components/ticket-cards";
import { TicketPage } from "@/components/ticket-page";
import { Notice } from "@/components/ui/notice";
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
  const one = cards.length === 1;
  // Only the organizer can end a ticket that somebody was given.
  const canceled = cards.some(({ ticket }) => ticket.status === "canceled");
  // One that was used before the organizer canceled is not paid back.
  const unused = cards.filter(({ ticket }) => !ticket.checked_in_at).length;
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
      before={
        canceled && (
          <Notice tone="danger">
            <h2 className="text-xl">Session canceled</h2>
            <p className="text-base">
              The organizer called this session off, so your{" "}
              {one ? "ticket does" : "tickets do"} not let anyone in.
              {unused > 0 && (
                <>
                  {" "}
                  The person who bought {one ? "it" : "them"} gets the money
                  back
                  {unused < cards.length &&
                    " for what was not used at the door"}
                  .
                </>
              )}
            </p>
            <p>
              The organizer’s reason is under{" "}
              <Link
                href="/dashboard/notifications"
                className="font-semibold underline underline-offset-4"
              >
                Notifications
              </Link>
              .
            </p>
          </Notice>
        )
      }
      after={
        !canceled && (
          <p className="subtle">
            Refunds go to the person who bought the {one ? "ticket" : "tickets"}
            .
          </p>
        )
      }
    />
  );
}
