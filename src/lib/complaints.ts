export const topics = {
  tickets: "Tickets",
  event: "The event",
  refund: "A refund",
  other: "Something else",
} as const;
export type Topic = keyof typeof topics;
export type ComplaintState =
  "open" | "answered" | "passed_on" | "solved" | "closed";
export type Complaint = {
  id: string;
  /** What people call the case by. */
  number: number;
  topic: Topic;
  state: ComplaintState;
  opened_at: string;
  passed_on_at: string | null;
  ended_at: string | null;
  /** Of a closed case. */
  outcome: "accepted" | "rejected" | null;
  note: string | null;
  event_title: string;
  starts_at: string;
  messages: {
    id: number;
    author: "buyer" | "host";
    body: string;
    created_at: string;
  }[];
};
export type BuyerComplaint = Complaint & {
  booking_id: string;
  may_pass_on: boolean;
  /** When it may be passed on without an answer, while the host owes one. */
  pass_on_from: string | null;
};
export type HostComplaint = Complaint & { buyer_name: string | null };
export type AdminComplaint = HostComplaint & {
  organizer_name: string;
  /** The administrator who looks at it is its host or its buyer. */
  own: boolean;
};
export type ComplaintList = "waiting" | "closed";
export const mostWords = 2000;
export const mostNote = 1000;
/** An outcome is a decision and not a payment. */
export const movesNoMoney =
  "An outcome moves no money. Refunds are made on the booking's page.";
