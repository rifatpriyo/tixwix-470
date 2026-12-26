import type {
  AdminComplaint,
  BuyerComplaint,
  Complaint,
} from "@/lib/complaints";
import type { MyPoints } from "@/lib/points";
import { labEvents, labId } from "./fixtures";

const hour = 3_600_000;
const ago = (hours: number) =>
  new Date(Date.now() - hours * hour).toISOString();
const said = (
  ...talk: [author: "buyer" | "host", hours: number, body: string][]
): Complaint["messages"] =>
  talk.map(([author, hours, body], index) => ({
    id: index + 1,
    author,
    body,
    created_at: ago(hours),
  }));
const complaint = (index: number, change: Partial<Complaint>): Complaint => ({
  id: labId(32, index),
  number: 1000 + index,
  topic: "event",
  state: "open",
  opened_at: ago(50),
  passed_on_at: null,
  ended_at: null,
  outcome: null,
  note: null,
  event_title: labEvents()[index % 2].title,
  starts_at: labEvents()[index % 2].sessions[0].starts_at!,
  messages: said([
    "buyer",
    50,
    "There was a pillar in front of my seat.\nNobody told me when I booked it.",
  ]),
  ...change,
});
const talk = said(
  ["buyer", 90, "আমার আসনের সামনে একটা খুঁটি ছিল, কিছুই দেখা যায়নি।"],
  ["host", 60, "We are sorry. The map of the hall shows the pillar."],
  ["buyer", 40, "It does not. Please look again."],
  ["host", 30, "We looked, and we cannot do more about it."],
);

/** A case that the host has answered, and one that is closed. */
export const labBuyerComplaints = (): BuyerComplaint[] =>
  [
    complaint(4, { state: "answered", messages: talk }),
    complaint(2, {
      topic: "refund",
      state: "closed",
      passed_on_at: ago(200),
      ended_at: ago(150),
      outcome: "accepted",
      note: "The organizer promised a refund and has to keep that promise.",
    }),
  ].map((one) => ({
    ...one,
    booking_id: labId(6, 0),
    may_pass_on: one.state === "answered",
    pass_on_from: null,
  }));
/** What waits for the host, what the host answered and what is over. */
export const labHostComplaints = () =>
  [
    complaint(5, {}),
    complaint(4, { state: "answered", messages: talk }),
    complaint(3, { topic: "other", state: "solved", ended_at: ago(20) }),
  ].map((one, index) => ({
    ...one,
    buyer_name: ["Nusrat Jahan", "আরিফ হোসেন", null][index],
  }));
/** One to decide, and one that is about the administrator's own event. */
export const labAdminComplaints = (): AdminComplaint[] =>
  [4, 5].map((index) => ({
    ...complaint(index, {
      state: "passed_on",
      passed_on_at: ago(10),
      messages: talk,
    }),
    buyer_name: "Nusrat Jahan",
    organizer_name: "Tin Roof Collective",
    own: index === 5,
  }));
export const labPoints = (): MyPoints => ({
  rules: {
    earn_minor: 10000,
    value_minor: 100,
    most_percent: 50,
    expire_months: 12,
  },
  balance: 41,
  expires_at: new Date(Date.now() + 320 * 24 * hour).toISOString(),
  entries: (
    [
      ["returned", 7, 1],
      ["taken_back", -4, 1],
      ["earned", 8, 0],
      ["used", -20, 0],
      ["earned", 50, 1],
      ["expired", -12, null],
      ["earned", 12, 0],
    ] as const
  ).map(([kind, points, event], index) => ({
    id: 7 - index,
    kind,
    points,
    created_at: ago(24 * (index + 1) * 5),
    booking_id: event === null ? null : labId(6, 0),
    event_title: event === null ? null : labEvents()[event].title,
  })),
});
