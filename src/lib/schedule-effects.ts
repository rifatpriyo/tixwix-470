import type { SessionOperation } from "@/lib/post-purchase";

export type ScheduleAction = "cancel" | "reschedule";

const units: [minutes: number, name: string][] = [
  [1440, "day"],
  [60, "hour"],
  [1, "minute"],
];
/** "1 day and 2 hours later" */
export function shiftText(ms: number) {
  let left = Math.round(Math.abs(ms) / 60_000);
  const parts = units.flatMap(([size, name]) => {
    const count = Math.floor(left / size);
    left -= count * size;
    return count ? [`${count} ${name}${count === 1 ? "" : "s"}`] : [];
  });
  const last = parts.pop();
  if (!last) return "at the same time";
  return `${parts.length ? `${parts.join(", ")} and ` : ""}${last} ${ms > 0 ? "later" : "earlier"}`;
}

/** The sessions that change_schedule accepts for an action. */
export const eligibleSessions = (
  sessions: SessionOperation[],
  action: ScheduleAction,
  now: number,
) =>
  sessions.filter(
    (session) =>
      !session.canceled_at &&
      (Date.parse(session.starts_at) > now ||
        (action === "cancel" &&
          !!session.ends_at &&
          Date.parse(session.ends_at) > now)),
  );

/** What a change does to customers, in the order they would notice it. It says
    what change_schedule in the database does, and nothing it does not know: how
    many people are on the waitlist is not known here. */
export function scheduleEffects(
  action: ScheduleAction,
  sessions: Pick<SessionOperation, "unused" | "passed_on">[],
) {
  const unused = sessions.reduce((sum, session) => sum + session.unused, 0);
  // Held by somebody other than the buyer. An older database does not say.
  const passed = sessions.reduce(
    (sum, { passed_on = 0 }) => sum + passed_on,
    0,
  );
  const asked = unused - passed;
  const one = sessions.length === 1;
  const count = (n: number) =>
    n === 1 ? "1 unused ticket" : `${n} unused tickets`;
  const sold =
    action === "cancel"
      ? [
          unused
            ? `${count(unused)} ${unused === 1 ? "stops" : "stop"} working at the door.`
            : "Nobody has an unused ticket.",
          ...(unused
            ? [
                `${passed ? "The people who bought them" : "Their owners"} can ask for all their money back. Nothing is paid back until they ask.`,
              ]
            : []),
        ]
      : [
          ...(unused ? [] : ["Nobody has an unused ticket."]),
          ...(asked
            ? [
                `${count(asked)} ${asked === 1 ? "is" : "are"} put on hold until the owner accepts the new time or asks for all their money back.`,
                "Everyone who accepts gets a new code. Tickets they downloaded before stop working.",
              ]
            : []),
          ...(passed
            ? [
                `${count(passed)} that the buyer passed on ${passed === 1 ? "goes" : "go"} along to the new time without a question, with a new code.`,
              ]
            : []),
        ];
  return [
    ...sold,
    "Seats that people are holding at checkout are let go. They cannot pay for them any more.",
    action === "cancel"
      ? `The waitlist for ${one ? "this session" : "these sessions"} closes.`
      : "People with a waitlist offer go back into the queue.",
    `Ticket holders and people on the waitlist read your reason under Notifications.`,
    ...(action === "cancel"
      ? ["A canceled session cannot be opened again."]
      : []),
  ];
}
