/** An invitation to a private event, as the database tells it. */
export type Invitation = {
  id: string;
  email: string;
  ticket_limit: number;
  reply_by: string;
  /** "expired" is an open one whose time is over. */
  state: "open" | "accepted" | "declined" | "withdrawn" | "expired";
  answered_at: string | null;
  /** Active holds, and tickets bought that are not canceled. */
  used: number;
};
export type GuestList = {
  /** Places in every session that takes place. */
  places: number;
  /** The limits of open and accepted invitations together. */
  promised: number;
  /** One more than a page shows when there is a next page. */
  guests: Invitation[];
};
/** The most tickets that one invitation can allow. */
export const mostInvited = 20;
export const upTo = (tickets: number) =>
  tickets === 1 ? "1 ticket" : `up to ${tickets} tickets`;
