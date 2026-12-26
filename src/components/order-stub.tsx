import { EventPoster } from "@/components/event-poster";
import { StubCard } from "@/components/ui/stub-card";
import {
  bdt,
  dhakaDay,
  dhakaTime,
  textLang,
  type EventLook,
} from "@/lib/events";
import { pointsText } from "@/lib/points";
import type { Reservation } from "@/lib/reservations";
import { cn } from "@/lib/utils";

/** Older databases leave the totals out, so the prices of the tickets stand in
    for them. */
export function amounts(booking: Reservation) {
  const items = booking.items.reduce(
    (sum, item) => sum + item.quantity * item.unit_price_minor,
    0,
  );
  const subtotal = booking.subtotal_minor ?? items;
  const discount = booking.discount_minor ?? 0;
  return {
    subtotal,
    discount,
    total: booking.total_minor ?? subtotal - discount,
  };
}

/** The order as a ticket stub: every seat above the perforation, the money
    below it. */
export function OrderStub({
  booking,
  event,
  short = false,
  className,
}: {
  booking: Reservation;
  event: EventLook | null;
  /** On phones, show only the event and the total. */
  short?: boolean;
  className?: string;
}) {
  const { subtotal, discount, total } = amounts(booking);
  const { points } = booking;
  const line = "flex items-baseline justify-between gap-4";
  return (
    <StubCard
      data-category={event?.category}
      className={className}
      tail={
        <dl className="space-y-2 tabular-nums">
          {discount > 0 && (
            <>
              <div className={cn(line, short && "max-lg:hidden")}>
                <dt>Subtotal</dt>
                <dd>{bdt(subtotal)}</dd>
              </div>
              <div className={cn(line, short && "max-lg:hidden")}>
                <dt>
                  {points?.used ? "Points used" : "Discount"}{" "}
                  {(points?.used || booking.promo_code) && (
                    <span className="subtle">
                      ({points?.used || booking.promo_code})
                    </span>
                  )}
                </dt>
                <dd>−{bdt(discount)}</dd>
              </div>
            </>
          )}
          <div className={`${line} font-semibold`}>
            <dt>Total</dt>
            <dd className="font-display text-2xl font-bold">{bdt(total)}</dd>
          </div>
          {points &&
            points.earns > 0 &&
            (booking.state === "pending" || booking.state === "confirmed") && (
              <div className={cn(line, "text-sm", short && "max-lg:hidden")}>
                <dt>
                  {booking.state === "pending"
                    ? "This purchase earns"
                    : "This purchase earned"}
                </dt>
                <dd>{pointsText(points.earns)}</dd>
              </div>
            )}
        </dl>
      }
    >
      <div className="flex gap-4">
        {event && (
          <EventPoster
            event={event}
            sizes="80px"
            className="w-20 shrink-0 self-start"
          />
        )}
        <div className="min-w-0">
          <h2
            lang={textLang(booking.event_title)}
            className="text-2xl break-words"
          >
            {booking.event_title || "Your reservation"}
          </h2>
          <p className="mt-1.5 text-sm font-medium tabular-nums">
            {dhakaDay(booking.starts_at)}, {dhakaTime(booking.starts_at)}{" "}
            <span className="font-normal text-muted-foreground">
              (Asia/Dhaka)
            </span>
          </p>
          {booking.venue_name && (
            <p lang={textLang(booking.venue_name)} className="subtle">
              {booking.venue_name}
            </p>
          )}
        </div>
      </div>
      <ul
        aria-label="Tickets"
        className={cn(
          "mt-5 divide-y border-t tabular-nums",
          short && "max-lg:hidden",
        )}
      >
        {booking.items.map((item) => (
          <li key={item.id} className={`${line} py-3 last:pb-1`}>
            <div className="min-w-0">
              <p lang={textLang(item.label)} className="font-medium">
                {item.label}
              </p>
              {item.seat_id ? (
                <p lang={textLang(item.category_name)} className="subtle">
                  {item.category_name}
                </p>
              ) : (
                <p className="subtle">
                  {item.quantity} × {bdt(item.unit_price_minor)}
                </p>
              )}
            </div>
            <p>{bdt(item.quantity * item.unit_price_minor)}</p>
          </li>
        ))}
      </ul>
    </StubCard>
  );
}
