import {
  checkoutSchema,
  selectionSchema,
  type CheckoutInput,
  type Selection,
} from "@/lib/reservations";

/** What this browser tab remembers about one event: the seats someone has
    chosen, and the last request they sent with its retry key. Storage may be
    switched off, so every read can answer null and every write may do nothing. */
const draft = (event: string) => `seats:${event}`;
const request = (event: string) => `checkout:${event}`;

function read(key: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* The page still works without it. */
  }
}
export const readRequest = (event: string) =>
  checkoutSchema.safeParse(read(request(event))).data ?? null;
export const saveRequest = (event: string, input: CheckoutInput | null) =>
  write(request(event), input);
export const readSelection = (event: string): Selection | null =>
  selectionSchema.safeParse(read(draft(event))).data ?? readRequest(event);
export const saveSelection = (event: string, selection: Selection | null) =>
  write(draft(event), selection);

export const sameSelection = (a: Selection, b: Selection) => {
  const plain = ({ session_id, seat_ids, general_admission }: Selection) =>
    JSON.stringify([
      session_id,
      seat_ids,
      general_admission.map((item) => [item.category_id, item.quantity]),
    ]);
  return plain(a) === plain(b);
};
