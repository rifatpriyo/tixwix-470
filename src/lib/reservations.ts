import type { BookingPoints } from "./points";
import type { RefundPolicy } from "./post-purchase";
import { saleState, type SaleTimes } from "./events";
import { z } from "zod";
import type { PaymentAttempt, Reconciliation } from "./checkout";
/** The most tickets in one booking. */
export const ticketLimit = 20;
/** What someone has chosen, before they ask for it. */
export const selectionSchema = z.object({
  session_id: z.string().uuid(),
  seat_ids: z.array(z.string().uuid()).max(20).default([]),
  general_admission: z
    .array(
      z.object({
        category_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .max(20)
    .default([]),
});
export type Selection = z.infer<typeof selectionSchema>;
export const checkoutSchema = z
  .object({
    session_id: selectionSchema.shape.session_id,
    idempotency_key: z.string().uuid(),
    seat_ids: selectionSchema.shape.seat_ids,
    general_admission: selectionSchema.shape.general_admission,
  })
  .superRefine((v, c) => {
    const quantity =
      v.seat_ids.length +
      v.general_admission.reduce((n, i) => n + i.quantity, 0);
    if (
      quantity < 1 ||
      quantity > 20 ||
      new Set(v.seat_ids).size !== v.seat_ids.length ||
      new Set(v.general_admission.map((i) => i.category_id)).size !==
        v.general_admission.length
    )
      c.addIssue({
        code: "custom",
        message: "Choose 1–20 tickets without duplicates.",
      });
  });
export const seatingSchema = z.object({
  version: z.number().int().positive(),
  category_id: z.string().uuid(),
  rows: z.number().int().min(1).max(8),
  columns: z.number().int().min(1).max(12),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type SeatingInput = z.infer<typeof seatingSchema>;
export type Seat = {
  id: string;
  category_id: string;
  section: string;
  row_label: string;
  row_index: number;
  seat_number: number;
  columns: number;
  label: string;
  available: boolean;
  /** Left out for a seat on the floor. */
  level?: Level;
  /** The organizer says a wheelchair user can reach and use this place. */
  accessible?: boolean;
  /** Never for sale, for example behind the sound desk. */
  blocked?: boolean;
};
export type Level = "floor" | "balcony";
/** What the seats of one section share, in the order they stand in: the floor
    from front to back, then the balcony. */
export type Section = {
  name: string;
  level: Level;
  /** Stands next to the section before it, not behind it. */
  beside: boolean;
  /** Seat numbers that an aisle follows. Null for layouts from before sections:
      those have one in the middle of rows of ten or more. */
  aisles: number[] | null;
};
export type Inventory = {
  session_id: string;
  server_now: string;
  eligible: boolean;
  canceled?: boolean;
  /** The kind of room. "concert-hall-v1" from a database without sections. */
  preview: string | null;
  /** Missing from a database without sections. */
  sections?: Section[];
  seats: Seat[];
  /** One that is not on sale has no free places. */
  categories: ({
    id: string;
    name: string;
    price_minor: number;
    kind: "numbered" | "general_admission";
    remaining: number | null;
  } & SaleTimes)[];
};
/** Whether a ticket type was on sale when the database answered. */
export const saleOf = (
  { server_now }: Pick<Inventory, "server_now">,
  category: SaleTimes,
) => saleState(category, Date.parse(server_now));
export const onSale = (inventory: Inventory) =>
  inventory.categories.filter((c) => saleOf(inventory, c) === "open");
/** The newest answer, with the seats that did not change taken from the one
    before. The site asks every 3 seconds, and usually nothing has to be drawn
    again. */
export function keepSeats(before: Inventory | null, next: Inventory) {
  if (before?.session_id !== next.session_id) return next;
  const same = (a: object, b: object) =>
    JSON.stringify(a) === JSON.stringify(b);
  const known = new Map(before.seats.map((seat) => [seat.id, seat]));
  const seats = next.seats.map((seat) => {
    const old = known.get(seat.id);
    return old && same(old, seat) ? old : seat;
  });
  const still =
    seats.length === before.seats.length &&
    seats.every((seat, index) => seat === before.seats[index]);
  return {
    ...next,
    seats: still ? before.seats : seats,
    ...(next.sections && {
      sections:
        before.sections && same(before.sections, next.sections)
          ? before.sections
          : next.sections,
    }),
  };
}
export type Reservation = {
  id: string;
  event_id: string;
  session_id: string;
  event_title: string;
  venue_name: string | null;
  starts_at: string | null;
  state: "pending" | "canceled" | "expired" | "confirmed";
  expires_at: string;
  created_at: string;
  confirmed_at: string | null;
  checkout_open: boolean;
  subtotal_minor: number;
  discount_minor: number;
  total_minor: number;
  currency: "BDT";
  promo_code: string | null;
  quote_version: number;
  refund_policy?: RefundPolicy | null;
  session_canceled?: boolean;
  /** Missing on a database without 20261231090000_complaints_and_points.sql. */
  points?: BookingPoints;
  payment: PaymentAttempt | null;
  reconciliation: Reconciliation | null;
  server_now: string;
  items: {
    id: string;
    category_id: string;
    seat_id: string | null;
    label: string;
    category_name: string;
    quantity: number;
    unit_price_minor: number;
  }[];
};
