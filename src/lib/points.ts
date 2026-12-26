/** One row of settings in the database. */
export type PointRules = {
  /** One point for every full amount of this size that was paid, in paisas. */
  earn_minor: number;
  /** What one point pays for, in paisas. */
  value_minor: number;
  most_percent: number;
  expire_months: number;
};
export type PointEntry = {
  id: number;
  kind: "earned" | "used" | "returned" | "taken_back" | "expired";
  /** Below zero for what went away. */
  points: number;
  created_at: string;
  booking_id: string | null;
  event_title: string | null;
};
export type MyPoints = {
  rules: PointRules;
  /** Below zero when a refund took back points that were used already. */
  balance: number;
  /** With a balance of zero, when it expired. */
  expires_at: string | null;
  /** One more than a page shows when there is a next page. */
  entries: PointEntry[];
};
/** Points on one booking. */
export type BookingPoints = {
  used: number;
  /** How many can be used on it now. */
  most: number;
  /** What the purchase earns, or has earned. */
  earns: number;
  value_minor: number;
};
export const pointsText = (count: number) =>
  `${count.toLocaleString("en-US").replace("-", "−")} ${Math.abs(count) === 1 ? "point" : "points"}`;
