"use client";

import { useMemo } from "react";
import { HallPreview } from "@/components/hall-preview";
import { counted } from "@/lib/seat-map";
import { capacities, planOf, seatCount, seatsOf } from "@/lib/seating";
import type { SeatingLayout } from "@/lib/seating";
import { bdt, textLang } from "@/lib/events";
import { clothFor } from "@/lib/hall/palette";

/** The hall of an event that is under review, as customers would find it. */
export function HallReview({
  hall,
  category,
}: {
  hall: SeatingLayout;
  /** Gives the stage its colour. */
  category: string;
}) {
  const plan = useMemo(() => planOf(hall), [hall]);
  const seats = useMemo(() => seatsOf(plan), [plan]);
  const prices = useMemo(
    () =>
      hall.categories.map(({ id, name, price_minor }) => ({
        id,
        name,
        price_minor: price_minor ?? 0,
        kind: "numbered" as const,
        remaining: null,
      })),
    [hall],
  );
  const colors = clothFor(prices.map(({ id }) => id));
  const sale = capacities(plan);
  const total = seatCount(plan);
  const free = sale.reduce((sum, seats) => sum + seats, 0);
  const accessible = plan.sections.reduce(
    (sum, one) => sum + one.accessible.length,
    0,
  );
  return (
    <section aria-labelledby="hall" data-category={category || "other"}>
      <h2 id="hall" className="text-3xl sm:text-4xl">
        The hall
      </h2>
      <p className="mt-2 max-w-prose text-sm">
        {counted(total)}
        {free < total && `, ${free} of them for sale`}
        {accessible
          ? `, ${accessible} accessible`
          : ". The organizer marked none as accessible"}
        . Customers choose their seats here.
      </p>
      <ul
        aria-label="Prices in the hall"
        className="mt-3 mb-5 flex flex-wrap gap-x-6 gap-y-1.5 text-sm"
      >
        {prices.map(
          ({ id, name, price_minor }, index) =>
            sale[index] > 0 && (
              <li key={id} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="size-3.5 rounded-sm"
                  style={{ background: colors.get(id) }}
                />
                <span lang={textLang(name)}>{name}</span>
                <span className="text-muted-foreground tabular-nums">
                  {bdt(price_minor)}, {counted(sale[index])}
                </span>
              </li>
            ),
        )}
      </ul>
      <HallPreview {...seats} prices={prices} room={hall.preview} />
    </section>
  );
}
