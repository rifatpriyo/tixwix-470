"use client";

import { useEffect, useState } from "react";
import { GuestsView } from "@/components/screens/guests-view";
import type { EventDetail } from "@/lib/events";
import type { GuestList, Invitation } from "@/lib/guests";

/** A guest list with buttons that work: what LabFrame answers changes the list,
    as the database would. */
export function LabGuests({
  event,
  first,
}: {
  event: EventDetail;
  first: GuestList;
}) {
  const [list, setList] = useState(first);
  useEffect(() => {
    const next = (change: Event) => {
      const one = (change as CustomEvent<Partial<Invitation>>).detail;
      setList((now) => {
        const old = now.guests.find(({ id }) => id === one.id);
        const guests = old
          ? now.guests.map((guest) =>
              guest === old ? { ...old, ...one } : guest,
            )
          : [one as Invitation, ...now.guests];
        return {
          ...now,
          guests,
          promised: guests
            .filter(({ state }) => state === "open" || state === "accepted")
            .reduce((sum, { ticket_limit }) => sum + ticket_limit, 0),
        };
      });
    };
    window.addEventListener("lab:guest", next);
    return () => window.removeEventListener("lab:guest", next);
  }, []);
  return <GuestsView event={event} list={list} />;
}
