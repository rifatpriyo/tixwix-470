/** What a period added up to. Every number is a sum over the same rows: see
    ReportRow. Money is in paisas. */
export type Figures = {
  sold: number;
  /** Ticket prices. */
  gross_minor: number;
  discount_minor: number;
  /** Ticket prices less discounts. */
  paid_minor: number;
  /** Tickets, not requests. */
  refunded: number;
  /** Positive. */
  refunded_minor: number;
  /** Paid less refunded. Negative when more went back than came in. */
  net_minor: number;
  attended: number;
};

/** How full one session is at this moment. sold + held + remaining = capacity. */
export type SessionNow = {
  capacity: number;
  sold: number;
  held: number;
  remaining: number;
  /** Part of sold. */
  refund_pending: number;
  attended: number;
};

export type HostReport = {
  event_id: string | null;
  session_id: string | null;
  /** Dhaka calendar days, both included. */
  from: string;
  to: string;
  generated_at: string;
  totals: Figures;
  /** Only days on which something happened. */
  days: (Figures & { day: string })[];
  /** When no event is chosen. */
  events: (Figures & { id: string; title: string })[] | null;
  /** When one is. */
  categories: (Figures & { id: string; name: string })[] | null;
  /** A session without a row in the period has no figures. */
  sessions:
    | (Partial<Figures> & {
        id: string;
        starts_at: string;
        canceled_at: string | null;
        now: SessionNow;
      })[]
    | null;
  /** Asked for and not decided yet. In no total. */
  open_refunds: { tickets: number; amount_minor: number };
  /** What the filters offer. Only the chosen event has sessions. */
  choices: {
    id: string;
    title: string;
    sessions:
      { id: string; starts_at: string; canceled_at: string | null }[] | null;
  }[];
};

/** Something that happened to one ticket. */
export type ReportRow = {
  at: string;
  kind: "sale" | "refund" | "check_in";
  event_title: string;
  starts_at: string | null;
  category_name: string;
  label: string;
  admission_number: number;
  /** Sales only. */
  price_minor: number | null;
  discount_minor: number | null;
  /** A sale is positive, a refund negative and a visit 0. */
  amount_minor: number;
};
