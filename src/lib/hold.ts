/** Words for the time that is left on a reservation. */

/** From here on the timer asks for attention. */
export const lastCall = 120;
const marks: [seconds: number, text: string][] = [
  [60, "1 minute left to pay."],
  [lastCall, "2 minutes left to pay."],
  [300, "5 minutes left to pay."],
];
/** What a screen reader should say when the clock moves from `before` to `now`
    seconds: at 5, 2 and 1 minutes, and never in between. */
export const holdNotice = (before: number, now: number) =>
  now > 0
    ? (marks.find(([mark]) => before > mark && now <= mark)?.[1] ?? null)
    : null;
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
