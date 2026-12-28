"use client";

import { useState } from "react";
import SeatPreview from "@/components/seat-preview";
import type { Hall, HallView } from "@/lib/hall/engine";
import type { RoomKind } from "@/lib/hall/kinds";
import type { Inventory, Seat, Section } from "@/lib/reservations";

/** Any room at any size, on its own. The hall is put on `window` so that
    scripts/lab-hall.mjs can measure it. */
export function HallStand({
  room,
  seats,
  sections,
  categories,
  poster,
  title,
  start,
}: {
  room: RoomKind;
  seats: Seat[];
  sections?: Section[];
  categories: Inventory["categories"];
  poster: string | null;
  title: string;
  start: HallView;
}) {
  const [chosen, setChosen] = useState(() =>
    seats
      .filter((seat) => seat.available)
      .slice(2, 5)
      .map((seat) => seat.id),
  );
  const [focus, setFocus] = useState<Seat | null>(
    () => seats[Math.floor(seats.length * 0.6)],
  );
  return (
    <SeatPreview
      room={room}
      seats={seats}
      sections={sections}
      seat={focus}
      categories={categories}
      chosen={chosen}
      poster={poster}
      title={title}
      start={start}
      onReady={(hall) => {
        (window as { hall?: Hall }).hall = hall;
      }}
      onPick={(seat) => {
        setFocus(seat);
        if (!seat.available) return false;
        setChosen((ids) =>
          ids.includes(seat.id)
            ? ids.filter((id) => id !== seat.id)
            : [...ids, seat.id],
        );
        return true;
      }}
    />
  );
}
