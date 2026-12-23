import jsqr from "jsqr";
import sharp, { type Sharp } from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { ConfirmedBooking, Ticket } from "@/lib/checkout";
import {
  calledOff,
  daysAway,
  givenTickets,
  needsAnswer,
  ownTickets,
  passedOn,
  splitBookings,
  stillOn,
  type MyEntry,
} from "@/lib/my-tickets";
import { noticeAbout, type Notice } from "@/lib/post-purchase";
import { ticketDocument, ticketQr } from "@/lib/ticket-document";
import type { CheckoutRepository } from "@/repositories/checkout";
import type { PostPurchaseRepository } from "@/repositories/post-purchase";
import { CheckoutService } from "@/services/checkout";
import { PostPurchaseService } from "@/services/post-purchase";

const code = "1A2B3C4D5E6F70818293A4B5C6D7E8F9";
const ticket: Ticket = {
  id: "7d3f1f0e-6f5e-4d55-9d57-2a4f0a4c1c11",
  booking_id: "7d3f1f0e-6f5e-4d55-9d57-2a4f0a4c1c12",
  session_id: "7d3f1f0e-6f5e-4d55-9d57-2a4f0a4c1c13",
  event_title: "মেঘের পরে রোদ <Live>",
  venue_name: "Hall & Stage",
  starts_at: "2026-12-15T01:00:00Z",
  category_name: "Hall seat",
  label: "Main D5",
  is_numbered: true,
  admission_number: 1,
  code,
  status: "valid",
  checked_in_at: null,
};
/** Reads the code the way a scanner would, after `change` has been at it. */
async function read(dataUrl: string, change = (image: Sharp) => image) {
  const { data, info } = await change(
    sharp(Buffer.from(dataUrl.split(",")[1], "base64")),
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return jsqr(new Uint8ClampedArray(data), info.width, info.height)?.data;
}

describe("ticket code", () => {
  it("can be read at full size, small and slightly blurred", async () => {
    const qr = await ticketQr(code);
    expect(await read(qr)).toBe(code);
    expect(await read(qr, (image) => image.resize(150))).toBe(code);
    expect(await read(qr, (image) => image.resize(300).blur(1.2))).toBe(code);
  });
  it("is pure black on pure white with four modules of quiet margin", async () => {
    const image = sharp(
      Buffer.from((await ticketQr(code)).split(",")[1], "base64"),
    );
    const { data, info } = await image
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(new Set(data)).toEqual(new Set([0, 255]));
    const module = 12;
    expect(info.width % module).toBe(0);
    for (let y = 0; y < info.height; y++)
      for (let x = 0; x < info.width; x++) {
        const edge = Math.min(x, y, info.width - 1 - x, info.height - 1 - y);
        if (edge < 4 * module && data[y * info.width + x] !== 255)
          throw new Error(`The margin is not white at ${x}, ${y}.`);
      }
  });
});

describe("ticket to download", () => {
  it("holds a readable code and everything the door needs", async () => {
    const html = await ticketDocument(ticket);
    const qr = html.match(/src="(data:image\/png;base64,[^"]+)"/)![1];
    expect(await read(qr)).toBe(code);
    for (const text of [
      "Main D5",
      "Hall seat",
      "Hall &amp; Stage",
      "15 Dec 2026, 07:00 (Asia/Dhaka)",
      "1A2B-3C4D-5E6F-7081-8293-A4B5-C6D7-E8F9",
      '<span lang="bn">মেঘের পরে রোদ &lt;Live&gt;</span>',
    ])
      expect(html).toContain(text);
  });
  it("asks for nothing from elsewhere and prints on white", async () => {
    const html = await ticketDocument(ticket);
    expect(html).not.toMatch(/<script|<link|@import|url\(|https?:/);
    expect(html).toMatch(/@media print/);
  });
  it("names a general admission and a canceled ticket", async () => {
    const html = await ticketDocument({
      ...ticket,
      is_numbered: false,
      category_name: "Standing floor",
      label: "Standing floor",
      admission_number: 3,
      status: "canceled",
    });
    expect(html).toContain("Standing floor");
    expect(html).toContain("Admission 3");
    expect(html).toContain("This ticket is canceled.");
  });
});

const now = Date.parse("2026-12-22T16:00:00Z"); // 22:00 in Dhaka
const booking = (id: string, starts_at: string): ConfirmedBooking => ({
  id,
  event_title: id,
  venue_name: "Hall",
  starts_at,
  confirmed_at: "2026-12-01T00:00:00Z",
});
describe("my tickets", () => {
  it("puts the soonest upcoming booking and the latest past one first", () => {
    const { upcoming, past } = splitBookings(
      [
        booking("later", "2027-01-05T12:00:00Z"),
        booking("old", "2026-11-01T12:00:00Z"),
        booking("soon", "2026-12-23T12:00:00Z"),
        booking("recent", "2026-12-20T12:00:00Z"),
      ],
      now,
    );
    expect(upcoming.map(({ id }) => id)).toEqual(["soon", "later"]);
    expect(past.map(({ id }) => id)).toEqual(["recent", "old"]);
  });
  it("keeps a session that has just started among the upcoming ones", () => {
    const { upcoming, past } = splitBookings(
      [
        booking("started", "2026-12-22T14:00:00Z"),
        booking("over", "2026-12-22T10:00:00Z"),
      ],
      now,
    );
    expect(upcoming.map(({ id }) => id)).toEqual(["started"]);
    expect(past.map(({ id }) => id)).toEqual(["over"]);
  });
  it("counts days as Dhaka does", () => {
    expect(daysAway("2026-12-22T17:30:00Z", now)).toBe("Today");
    expect(daysAway("2026-12-22T18:30:00Z", now)).toBe("Tomorrow");
    expect(daysAway("2026-12-25T12:00:00Z", now)).toBe("In 3 days");
    expect(daysAway("2026-12-22T15:00:00Z", now)).toBe("Already started");
  });
  it("calls a booking off only when every ticket is canceled", () => {
    const row = booking("a", "2027-01-05T12:00:00Z");
    const seat = (status: Ticket["status"]) => ({ label: "D5", status });
    expect(calledOff({ ...row, tickets: [seat("canceled")] })).toBe(true);
    expect(
      calledOff({ ...row, tickets: [seat("canceled"), seat("valid")] }),
    ).toBe(false);
    expect(calledOff(row)).toBe(false);
  });

  const service = (repository: Partial<CheckoutRepository>) =>
    new CheckoutService(repository as CheckoutRepository, {
      id: "1",
      email: "a@example.com",
      roles: ["customer"],
    });
  it("reads every page of bookings and each booking once", async () => {
    const rows = Array.from({ length: 60 }, (_, index) =>
      booking(String(index), "2027-01-05T12:00:00Z"),
    );
    const confirmedBookings = vi.fn(async (page: number) =>
      rows.slice((page - 1) * 25, (page - 1) * 25 + 26),
    );
    const found = await service({ confirmedBookings }).allBookings();
    expect(confirmedBookings).toHaveBeenCalledTimes(3);
    expect(found.map(({ id }) => id)).toEqual(rows.map(({ id }) => id));
  });
  it("adds seats without codes, and lists a booking even without its seats", async () => {
    const bookingTickets = vi.fn(async (id: string) => {
      if (id === "b") throw new Error("offline");
      return [ticket];
    });
    const found = await service({ bookingTickets }).withTickets([
      booking("a", "2027-01-05T12:00:00Z"),
      booking("b", "2027-01-06T12:00:00Z"),
    ]);
    expect(found[0].tickets).toEqual([{ label: "Main D5", status: "valid" }]);
    expect(found[1].tickets).toBeUndefined();
    expect(JSON.stringify(found)).not.toContain(code);
  });
  it("puts seats in the order people count in", async () => {
    const bookingTickets = async () =>
      ["F10", "F9", "E12", "F1"].map((label) => ({ ...ticket, label }));
    const found = await service({ bookingTickets }).bookingTickets("a");
    expect(found.map(({ label }) => label)).toEqual(["E12", "F1", "F9", "F10"]);
  });
  it("knows when a changed date waits for an answer", () => {
    const booked = (status: Ticket["status"]) => ({
      ...booking("a", "2027-01-05T12:00:00Z"),
      tickets: [{ label: "D5", status }],
    });
    expect(needsAnswer(booked("schedule_hold"))).toBe(true);
    for (const status of ["valid", "canceled", "refund_pending"] as const)
      expect(needsAnswer(booked(status))).toBe(false);
    expect(needsAnswer(booking("a", "2027-01-05T12:00:00Z"))).toBe(false);
  });
  it("counts a ticket that was passed on as somebody else's", () => {
    const booked = (...statuses: Ticket["status"][]) => ({
      ...booking("a", "2027-01-05T12:00:00Z"),
      tickets: statuses.map((status, n) => ({ label: `D${n}`, status })),
    });
    const some = booked("passed_on", "valid");
    expect(ownTickets(some)?.map(({ label }) => label)).toEqual(["D1"]);
    expect([passedOn(some), stillOn(some)]).toEqual([false, true]);
    // None left: not the next event, but nobody called it off either.
    for (const none of [
      booked("passed_on", "passed_on"),
      booked("passed_on", "canceled"),
    ])
      expect([passedOn(none), calledOff(none), stillOn(none)]).toEqual([
        true,
        false,
        false,
      ]);
    const off = booked("canceled");
    expect([passedOn(off), stillOn(off)]).toEqual([false, false]);
    // Nothing is known about the tickets, so nothing is said about them.
    const unknown = booking("a", "2027-01-05T12:00:00Z");
    expect(ownTickets(unknown)).toBeUndefined();
    expect([passedOn(unknown), stillOn(unknown)]).toEqual([false, true]);
  });
  it("lists what somebody was given once for each session, among the bookings", () => {
    const given = (
      id: string,
      session_id: string,
      starts_at: string,
      label: string,
      received_from: string | null,
    ): Ticket => ({
      ...ticket,
      id,
      booking_id: null,
      event_id: "e",
      session_id,
      starts_at,
      label,
      transfer: { refusal: null, offer: null, passed_to: null, received_from },
    });
    const entries = givenTickets([
      given("t1", "s1", "2027-01-06T12:00:00Z", "F10", "Nusrat"),
      given("t2", "s2", "2027-01-08T12:00:00Z", "A1", null),
      given("t3", "s1", "2027-01-06T12:00:00Z", "F9", "Nusrat"),
      given("t4", "s1", "2027-01-06T12:00:00Z", "F11", "Arif"),
    ]);
    expect(entries).toMatchObject([
      { id: "t2", from: [] },
      {
        id: "t3",
        session_id: "s1",
        event_id: "e",
        from: ["Nusrat", "Arif"],
        tickets: [{ label: "F9" }, { label: "F10" }, { label: "F11" }],
      },
    ]);
    expect(JSON.stringify(entries)).not.toContain(code);
    // A new date is a question for the buyer only.
    const [held] = givenTickets([{ ...ticket, status: "schedule_hold" }]);
    expect(needsAnswer(held)).toBe(false);
    const { upcoming } = splitBookings<MyEntry>(
      [
        booking("last", "2027-01-09T12:00:00Z"),
        booking("first", "2027-01-05T12:00:00Z"),
        ...entries,
      ],
      now,
    );
    expect(upcoming.map(({ id }) => id)).toEqual(["first", "t3", "t2", "last"]);
    expect(upcoming.every(stillOn)).toBe(true);
  });
});

describe("notifications (mocked database)", () => {
  const notice = (id: string, about: Partial<Notice>): Notice => ({
    id,
    kind: "cancellation",
    title: "Session canceled",
    message: "The hall has no power.",
    booking_id: null,
    waitlist_id: null,
    delivered_at: "2027-01-05T12:00:00Z",
    read_at: null,
    ...about,
  });
  const sent = [
    notice("1", { booking_id: "b1" }),
    notice("2", { booking_id: "b2" }),
    notice("3", { waitlist_id: "w1" }),
    notice("4", {}),
  ];
  const inbox = (repository: Partial<PostPurchaseRepository>) =>
    new PostPurchaseService(repository as PostPurchaseRepository, {
      id: "1",
      email: "a@example.com",
      roles: ["customer"],
    }).inbox(1);
  it("say which event they are about, as far as it is known", async () => {
    const bookedEvents = vi.fn(async () => [
      { id: "b1", confirmed_event_title: "Port City Final" },
      // Held, but never paid for.
      { id: "b2", confirmed_event_title: null },
    ]);
    const run = vi.fn(async (name: string) =>
      name === "notification_inbox"
        ? sent
        : [{ id: "w1", event_title: "Paper Lantern Planet" }],
    ) as unknown as PostPurchaseRepository["run"];
    const found = await inbox({ run, bookedEvents });
    expect(found.map(({ event_title }) => event_title)).toEqual([
      "Port City Final",
      undefined,
      "Paper Lantern Planet",
      undefined,
    ]);
    expect(bookedEvents).toHaveBeenCalledWith(["b1", "b2"]);
  });
  it("keep the title that the database sends, and look up only the others", async () => {
    const bookedEvents = vi.fn(async () => [
      { id: "b2", confirmed_event_title: "Port City Final" },
    ]);
    const run = vi.fn(async () => [
      // Somebody who was given a ticket has no booking to look it up in.
      notice("1", { ticket_id: "t1", event_title: "Two Storeys High" }),
      notice("2", { booking_id: "b1", event_title: "Kite Day" }),
      notice("3", { booking_id: "b2" }),
    ]) as unknown as PostPurchaseRepository["run"];
    const found = await inbox({ run, bookedEvents });
    expect(found.map(({ event_title }) => event_title)).toEqual([
      "Two Storeys High",
      "Kite Day",
      "Port City Final",
    ]);
    expect(bookedEvents).toHaveBeenCalledWith(["b2"]);
  });
  it("still arrive when the events cannot be looked up", async () => {
    const run = vi.fn(async (name: string) => {
      if (name === "notification_inbox") return sent;
      throw new Error("offline");
    }) as unknown as PostPurchaseRepository["run"];
    const bookedEvents = async () => Promise.reject(new Error("offline"));
    expect(await inbox({ run, bookedEvents })).toEqual(sent);
  });
  it("do not repeat a name the message has already", () => {
    const event_title = "Port City Final";
    expect(noticeAbout(notice("1", { event_title }))).toBe(event_title);
    const message = "Your tickets for Port City Final are ready.";
    expect(noticeAbout(notice("1", { event_title, message }))).toBeNull();
    expect(noticeAbout(notice("1", {}))).toBeNull();
  });
});
