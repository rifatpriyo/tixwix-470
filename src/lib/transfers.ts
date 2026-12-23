import type { Ticket } from "@/lib/checkout";

/** "canceled": the sender took it back. "closed": the ticket could no longer
    change hands, because it was used or refunded or its session changed. */
export type TransferState =
  "pending" | "accepted" | "declined" | "canceled" | "expired" | "closed";
export type TransferAction = "accept" | "decline" | "cancel";

/** One offer of one ticket, as one of the two people in it may see it. */
export type Transfer = {
  id: string;
  role: "sender" | "recipient";
  state: TransferState;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  to_email: string;
  from_name: string | null;
  /** Only for the person who has the ticket now. */
  ticket_id: string | null;
  event_id: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  label: string;
  category_name: string;
  is_numbered: boolean;
  admission_number: number;
};

/** What other people offer this person now, and what they gave them. */
export type ReceivedTickets = { offers: Transfer[]; tickets: Ticket[] };

/** Whether to show "Send ticket". The database decides again when it is
    pressed. A ticket from a database without 20261224090000_ticket_transfers.sql
    has no `transfer`, and nobody can send it. */
export const canSend = ({ status, transfer }: Ticket) =>
  status === "valid" && !!transfer && !transfer.refusal && !transfer.offer;
