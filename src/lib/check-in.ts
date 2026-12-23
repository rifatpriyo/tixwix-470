import type { AdmissionEvent, CheckInResult } from "@/lib/checkout";
import { dhakaDay, dhakaTime } from "@/lib/events";

/** `passed_on`: the code from before somebody gave the ticket to another person.
    `unchecked`: no usable answer came back, so nobody knows about the ticket. */
export type Outcome = CheckInResult["status"] | "passed_on" | "unchecked";
export type Tone = "pass" | "hold" | "stop" | "none";

/** What the door shows for each answer. `stay` is how long it covers the camera
    before scanning goes on: a glance for a yes, time to read for a no. Without
    it, the screen waits for a person. */
export const outcomes: Record<
  Outcome,
  { tone: Tone; title: string; short: string; stay?: number }
> = {
  accepted: {
    tone: "pass",
    title: "Entry accepted.",
    short: "Let in",
    stay: 1800,
  },
  already_checked_in: {
    tone: "hold",
    title: "This ticket was already checked in.",
    short: "Used before",
    stay: 5000,
  },
  wrong_session: {
    tone: "hold",
    title: "This ticket belongs to another session.",
    short: "Other session",
    stay: 5000,
  },
  invalid: {
    tone: "stop",
    title: "This ticket is invalid or canceled.",
    short: "Not valid",
    stay: 5000,
  },
  passed_on: {
    tone: "stop",
    title: "This ticket was passed on.",
    short: "Passed on",
    stay: 5000,
  },
  unchecked: {
    tone: "none",
    title: "This ticket was not checked.",
    short: "Not checked",
  },
};

/** The rest of what the door says about a code that was refused. */
export const refusedDetail = {
  invalid:
    "It may be for another event, paid back, or waiting for its owner to accept a new date.",
  passed_on: "Its new holder has a new code. This one stopped working.",
};

/** An older database gives no reason, and then the ticket is just not valid. */
export const outcomeOf = (result: CheckInResult): Outcome =>
  result.status === "invalid" && result.reason === "transferred"
    ? "passed_on"
    : result.status;

/** Where to send somebody: the seat, and its ticket category in small. */
export function placeOf(result: CheckInResult) {
  if (!("label" in result) || !result.label) return null;
  const { label, category_name: category } = result;
  return { label, category: category && category !== label ? category : null };
}
export type Place = NonNullable<ReturnType<typeof placeOf>>;

const hour = 3_600_000;
const start = (session: { starts_at: string }) =>
  new Date(session.starts_at).getTime();

/** The session people are most likely arriving for: the nearest start. One that
    began over two hours ago gives way to anything in the next half day. */
export function sessionNow(sessions: AdmissionEvent["sessions"], now: number) {
  const distance = (at: number) =>
    Math.abs(at - now) + (at < now - 2 * hour ? 12 * hour : 0);
  return sessions.reduce<AdmissionEvent["sessions"][number] | undefined>(
    (best, session) =>
      !best || distance(start(session)) < distance(start(best))
        ? session
        : best,
    undefined,
  );
}

/** The event to open with: the one asked for, or the one nearest to now. */
export function eventNow(
  events: AdmissionEvent[],
  now: number,
  asked?: string,
): AdmissionEvent | undefined {
  const known = events.find((event) => event.id === asked);
  if (known) return known;
  const next = sessionNow(
    events.flatMap(({ sessions }) => sessions),
    now,
  );
  return (
    events.find(({ sessions }) => next && sessions.includes(next)) ?? events[0]
  );
}

/** Today's events first. Everybody else's day is further down the list. */
export function eventGroups(events: AdmissionEvent[], now: number) {
  const today = dhakaDay(new Date(now).toISOString());
  const place = ({ sessions }: AdmissionEvent) =>
    !sessions.length
      ? 2
      : sessions.some(({ starts_at }) => dhakaDay(starts_at) === today)
        ? 0
        : 1;
  return ["Today", "Other days", "No session yet"]
    .map((label, index) => ({
      label,
      events: events.filter((event) => place(event) === index),
    }))
    .filter((group) => group.events.length);
}

/** When a ticket was let in, as somebody at the door would say it. */
export function letIn(at: string, now: number) {
  const minutes = Math.floor((now - new Date(at).getTime()) / 60_000);
  const day = dhakaDay(at);
  const time = dhakaTime(at);
  if (day !== dhakaDay(new Date(now).toISOString())) return `${day}, ${time}`;
  if (minutes < 1) return `${time}, just now`;
  if (minutes < 60)
    return `${time}, ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  return `${time}, ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}
