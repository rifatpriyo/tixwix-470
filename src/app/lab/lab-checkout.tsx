"use client";

import { useEffect, useState } from "react";
import type { LabCheckout as State } from "./fixtures";
import { CheckoutPanel } from "@/components/checkout-panel";
import type { CheckoutEvent } from "@/components/order-stub";
import type { Reservation } from "@/lib/reservations";

/** The checkout with every state at hand. LabFrame answers its buttons and says
    which state comes next, so the whole step can be tried without a database. */
export function LabCheckout({
  bookings,
  first,
  event,
}: {
  bookings: Record<State, Reservation>;
  first: State;
  event: CheckoutEvent;
}) {
  const [state, setState] = useState(first);
  useEffect(() => {
    const next = (e: Event) => setState((e as CustomEvent<State>).detail);
    window.addEventListener("lab:checkout", next);
    return () => window.removeEventListener("lab:checkout", next);
  }, []);
  return <CheckoutPanel booking={bookings[state]} event={event} demo />;
}
