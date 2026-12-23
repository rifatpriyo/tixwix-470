import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { dhakaDate, textLang } from "@/lib/events";
import { ticketName, type Transfer } from "@/lib/transfers";

/** Tickets that somebody wants to give this person, at the top of My account and
    My tickets. Nothing when there are none. */
export function TicketOffers({ offers }: { offers?: Transfer[] }) {
  if (!offers?.length) return null;
  return (
    <section aria-labelledby="ticket-offers" className="mb-8">
      <h2 id="ticket-offers" className="mb-3 text-2xl">
        {offers.length === 1
          ? "A ticket is waiting for you"
          : `${offers.length} tickets are waiting for you`}
      </h2>
      <ul className="grid gap-3">
        {offers.map((offer) => {
          const { id, event_title, from_name, expires_at } = offer;
          const name = ticketName(offer);
          return (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl bg-success-soft p-4 text-success-soft-foreground sm:px-5"
            >
              <div className="min-w-0">
                <h3
                  lang={textLang(event_title)}
                  className="text-xl break-words"
                >
                  {event_title}
                </h3>
                <p className="text-sm break-words">
                  <span lang={textLang(name)} className="font-medium">
                    {name}
                  </span>
                  {from_name && (
                    <>
                      , from <span lang={textLang(from_name)}>{from_name}</span>
                    </>
                  )}
                </p>
                <p className="text-sm tabular-nums">
                  You can accept it until {dhakaDate(expires_at)} (Asia/Dhaka).
                </p>
              </div>
              <Link href={`/transfers/${id}`} className={buttonVariants()}>
                See the offer
                <span className="sr-only">
                  {" "}
                  of {name} for {event_title}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
