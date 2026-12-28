"use client";

import { AccessIcon } from "@/components/access-icon";
import { Button } from "@/components/ui/button";
import { bdt, textLang } from "@/lib/events";
import type { Seat } from "@/lib/reservations";

/** One seat of the stadium, with a picture of what can be seen from it. */
export function SeatCard({
  seat,
  called,
  color,
  price,
  state,
  about,
  picture,
  chosen,
  onPick,
  onSit,
}: {
  seat: Seat;
  called: string;
  color?: string;
  price: { name: string; price_minor: number } | null;
  state: string;
  /** Where it is, in words. */
  about: string;
  /** Missing until it has been drawn. */
  picture?: string;
  chosen: boolean;
  /** Only where seats can be chosen. */
  onPick?: () => void;
  onSit: () => void;
}) {
  return (
    <section
      aria-label="Selected seat"
      className="grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-2 border-t bg-popover p-3 text-sm @min-[640px]:absolute @min-[640px]:top-3 @min-[640px]:right-3 @min-[640px]:w-56 @min-[640px]:grid-cols-1 @min-[640px]:rounded-lg @min-[640px]:border @min-[640px]:border-input @min-[640px]:shadow-overlay"
    >
      <div className="aspect-video overflow-hidden rounded-md bg-muted @min-[640px]:[@media(height<44rem)]:hidden">
        {picture && (
          // A picture that this page has drawn itself, so nothing to optimize.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={picture}
            alt={`View from ${called}`}
            className="size-full object-cover"
          />
        )}
      </div>
      <div>
        <p className="flex items-center gap-1.5 font-semibold">
          <span
            aria-hidden
            className="size-3 shrink-0 rounded-sm"
            style={{ background: color }}
          />
          <span lang={textLang(seat.section)}>{seat.section}</span>
        </p>
        <p>
          Row {seat.row_label}, seat {seat.seat_number}
          {price && (
            <span className="font-medium"> · {bdt(price.price_minor)}</span>
          )}
        </p>
        <p className="text-muted-foreground">{about}</p>
        <p className="flex items-center gap-1.5">
          {state}
          {seat.accessible && !seat.blocked && (
            <>
              <AccessIcon /> Accessible
            </>
          )}
        </p>
      </div>
      <div className="col-span-full flex gap-2">
        {onPick && (
          <Button size="sm" className="min-h-11 flex-1" onClick={onPick}>
            {chosen ? "Remove" : "Choose"}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className="min-h-11 flex-1"
          onClick={onSit}
        >
          Sit here
        </Button>
      </div>
    </section>
  );
}
