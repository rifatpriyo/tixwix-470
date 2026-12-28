"use client";

import { useEffect, useState } from "react";
import type { LabCheckout as State } from "./fixtures";
import { CheckoutPanel } from "@/components/checkout-panel";
import type { EventLook } from "@/lib/events";
import type { Reservation } from "@/lib/reservations";

/** The state, and the account that was chosen to get there. */
type Now = { state: State; method?: string };

/** The checkout with every state at hand. LabFrame answers its buttons and says
    which state comes next, so the whole step can be tried without a database. */
export function LabCheckout({
  bookings,
  first,
  event,
}: {
  bookings: Record<State, Reservation>;
  first: State;
  event: EventLook;
}) {
  const [{ state, method }, setNow] = useState<Now>({ state: first });
  useEffect(() => {
    const next = (e: Event) => setNow((e as CustomEvent<Now>).detail);
    window.addEventListener("lab:checkout", next);
    return () => window.removeEventListener("lab:checkout", next);
  }, []);
  const booking = bookings[state];
  return (
    <CheckoutPanel
      booking={
        method && booking.payment
          ? { ...booking, payment: { ...booking.payment, method } }
          : booking
      }
      event={event}
      demo
    />
  );
}
