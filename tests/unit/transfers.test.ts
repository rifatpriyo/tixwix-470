import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  rpc: vi.fn(),
  events: vi.fn(),
}));
vi.mock("@/services/context", () => ({ requestContext: mocks.context }));
vi.mock("@/services/events", () => ({
  publicEvents: () => ({ find: mocks.events }),
}));

import { ticketDownload } from "@/controllers/checkout";
import {
  answerTransfer,
  getTransfer,
  offerTicket,
  receivedTickets,
} from "@/controllers/transfers";
import type { Ticket } from "@/lib/checkout";
import {
  canSend,
  ticketName,
  type Transfer,
  type TransferState,
} from "@/lib/transfers";
import { TransferRepository } from "@/repositories/transfers";
import { accountHome } from "@/services/account-home";
import { TransferService } from "@/services/transfers";

const origin = "https://tixwix.example";
const id = (n: number) =>
  `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const transfer: Transfer = {
  id: id(1),
  role: "sender",
  state: "pending",
  created_at: "2027-01-01T00:00:00Z",
  expires_at: "2027-01-03T00:00:00Z",
  decided_at: null,
  to_email: "arif@example.com",
  from_name: "Nusrat Jahan",
  ticket_id: id(2),
  event_id: id(3),
  event_title: "Two Storeys High",
  venue_name: "Meghna Hall",
  starts_at: "2027-02-01T13:00:00Z",
  label: "Balcony A10",
  category_name: "Balcony seat",
  is_numbered: true,
  admission_number: 1,
};
const ticket: Ticket = {
  id: id(2),
  booking_id: null,
  event_id: id(3),
  session_id: id(4),
  event_title: "Two Storeys High",
  venue_name: "Meghna Hall",
  starts_at: "2027-02-01T13:00:00Z",
  category_name: "Balcony seat",
  label: "Balcony A10",
  is_numbered: true,
  admission_number: 1,
  code: "1234567890ABCDEF1234567890ABCDEF",
  status: "valid",
  checked_in_at: null,
  transfer: {
    refusal: null,
    offer: null,
    passed_to: null,
    received_from: "Nusrat Jahan",
  },
};

const post = (data: unknown, from = origin) =>
  new Request(`${origin}/api/transfers`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: from },
    body: JSON.stringify(data),
  });
const get = (query = "") => new Request(`${origin}/api/transfers${query}`);
const address = { email: "arif@example.com" };
const accept = { action: "accept" };
/** The four requests, each as it should be. */
const requests = {
  offer: () => offerTicket(post(address), id(2)),
  list: () => receivedTickets(get()),
  read: () => getTransfer(get(), id(1)),
  answer: () => answerTransfer(post(accept), id(1)),
};
const answers = (data: unknown) =>
  mocks.rpc.mockResolvedValue({ data, error: null });
const refuse = (code: string, message = "") =>
  mocks.rpc.mockResolvedValue({ data: null, error: { code, message } });
const as = (...roles: string[]) =>
  mocks.context.mockResolvedValue({
    viewer: { id: "somebody", roles },
    db: { rpc: mocks.rpc },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_URL", origin);
  as("customer");
  answers(transfer);
});
afterEach(() => vi.unstubAllEnvs());

describe("sending a ticket (mocked Supabase RPCs)", () => {
  it("offers the ticket in the address to the trimmed email", async () => {
    const response = await offerTicket(
      post({ email: " Arif@example.com ", ticket: id(9), from_id: id(9) }),
      id(2),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ transfer });
    expect(mocks.rpc.mock.calls).toEqual([
      ["offer_ticket", { p_ticket: id(2), p_email: "Arif@example.com" }],
    ]);
  });
  it("shows an address that is not one beside its field", async () => {
    for (const email of ["", "arif", "arif@example", undefined]) {
      const response = await offerTicket(post({ email }), id(2));
      expect(response.status).toBe(422);
      expect((await response.json()).fields.email).toHaveLength(1);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    // The database has the last word, and it knows no fields.
    refuse("22023", "Enter a whole email address.");
    const response = await requests.offer();
    expect(response.status).toBe(422);
    expect(await response.json()).not.toHaveProperty("fields");
  });
  it("reads and answers one offer", async () => {
    const read = await requests.read();
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    expect(await read.json()).toEqual({ transfer });
    expect(mocks.rpc).toHaveBeenLastCalledWith("ticket_transfer", {
      p_id: id(1),
    });
    for (const action of ["accept", "decline", "cancel"]) {
      expect((await answerTransfer(post({ action }), id(1))).status).toBe(200);
      expect(mocks.rpc).toHaveBeenLastCalledWith("respond_to_transfer", {
        p_id: id(1),
        p_action: action,
      });
    }
  });
  it("answers 200 whatever the state is, also when it was too late", async () => {
    const states: Record<TransferState, true> = {
      pending: true,
      accepted: true,
      declined: true,
      canceled: true,
      expired: true,
      closed: true,
    };
    for (const state of Object.keys(states)) {
      answers({ ...transfer, state });
      for (const send of [requests.answer, requests.read]) {
        const response = await send();
        expect(response.status).toBe(200);
        expect((await response.json()).transfer.state).toBe(state);
      }
    }
  });
  it("lists 25 tickets and says whether there are more", async () => {
    const tickets = Array.from({ length: 26 }, (_, n) => ({
      ...ticket,
      id: id(n + 10),
    }));
    answers({ offers: [transfer], tickets });
    const full = await (await receivedTickets(get("?page=2"))).json();
    expect(full).toMatchObject({
      offers: [transfer],
      page: 2,
      has_more: true,
    });
    expect(full.tickets).toHaveLength(25);
    expect(mocks.rpc).toHaveBeenLastCalledWith("received_tickets", {
      p_page: 2,
    });
    answers({ offers: [], tickets: tickets.slice(0, 25) });
    expect(await (await receivedTickets(get())).json()).toMatchObject({
      page: 1,
      has_more: false,
    });
    expect((await receivedTickets(get("?page=0"))).status).toBe(422);
  });
  it("asks who it is, what they may do and where the request comes from", async () => {
    mocks.context.mockResolvedValue(null);
    for (const send of Object.values(requests))
      expect((await send()).status).toBe(401);
    as("host");
    for (const send of Object.values(requests))
      expect((await send()).status).toBe(403);
    as("customer");
    const foreign = "https://foreign.example";
    expect((await offerTicket(post(address, foreign), id(2))).status).toBe(403);
    expect((await answerTransfer(post(accept, foreign), id(1))).status).toBe(
      403,
    );
    expect((await answerTransfer(post({ action: "keep" }), id(1))).status).toBe(
      422,
    );
    for (const send of [
      () => offerTicket(post(address), "x"),
      () => getTransfer(get(), "x"),
      () => answerTransfer(post(accept), "x"),
    ])
      expect((await send()).status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("turns every refusal of the database into its status", async () => {
    for (const [code, status] of [
      ["P0002", 404],
      ["42501", 403],
      ["PT409", 409],
      ["22023", 422],
      ["XX000", 503],
    ] as const) {
      refuse(code, "This ticket has been used.");
      for (const send of Object.values(requests)) {
        const response = await send();
        expect(response.status).toBe(status);
        // Only a conflict is written for the person who reads it.
        const { error } = await response.json();
        if (status === 409) expect(error).toBe("This ticket has been used.");
        else expect(error).not.toContain("used");
      }
    }
  });
  it("has empty lists, no offers and one sentence without the migration", async () => {
    refuse("PGRST202", "Could not find the function");
    const list = await requests.list();
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({
      offers: [],
      tickets: [],
      page: 1,
      has_more: false,
    });
    expect((await requests.read()).status).toBe(404);
    for (const send of [requests.offer, requests.answer]) {
      const response = await send();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "Tickets cannot be sent on this site yet.",
        code: "TRANSFERS_UNAVAILABLE",
      });
    }
  });
});

describe("who can download a ticket (mocked Supabase RPCs)", () => {
  const download = () =>
    ticketDownload(new Request(`${origin}/api/tickets/x/download`), id(2));
  it("gives it to a holder, who has no booking", async () => {
    answers(ticket);
    const response = await download();
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("1234-5678-90AB-CDEF");
  });
  it("refuses the buyer once it was passed on, and strangers", async () => {
    answers({ ...ticket, booking_id: id(5), status: "passed_on", code: "" });
    const response = await download();
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("You passed this ticket on.");
    refuse("P0002");
    expect((await download()).status).toBe(404);
  });
});

describe("a ticket that can be sent", () => {
  const sent = { id: id(1), to_email: "arif@example.com", expires_at: "" };
  it("is valid, not on offer, and in a database that knows about it", () => {
    expect(canSend(ticket)).toBe(true);
    const { transfer: known, ...older } = ticket;
    expect(canSend(older)).toBe(false);
    for (const transfer of [
      { ...known!, refusal: "This session has started." },
      { ...known!, offer: sent },
    ])
      expect(canSend({ ...ticket, transfer })).toBe(false);
    const statuses: Record<Ticket["status"], boolean> = {
      valid: true,
      canceled: false,
      refund_pending: false,
      schedule_hold: false,
      passed_on: false,
    };
    for (const [status, able] of Object.entries(statuses))
      expect(canSend({ ...ticket, status: status as Ticket["status"] })).toBe(
        able,
      );
  });
});

describe("the name of a ticket", () => {
  it("is its seat, or which admission it is", () => {
    expect(ticketName(transfer)).toBe("Balcony A10");
    expect(
      ticketName({
        ...transfer,
        is_numbered: false,
        category_name: "Floor",
        admission_number: 2,
      }),
    ).toBe("Floor · Admission 2");
  });
});

describe("everything a person was given (mocked Supabase RPCs)", () => {
  it("is read page by page, with each ticket once", async () => {
    const all = Array.from({ length: 60 }, (_, n) => ({
      ...ticket,
      id: id(n + 10),
    }));
    mocks.rpc.mockImplementation(async (_, { p_page: page }) => ({
      data: {
        offers: [transfer],
        tickets: all.slice((page - 1) * 25, (page - 1) * 25 + 26),
      },
      error: null,
    }));
    const found = await new TransferService(
      new TransferRepository({ rpc: mocks.rpc } as never),
      { id: "1", email: "a@example.com", roles: ["customer"] },
    ).allReceived();
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    expect(found.tickets.map(({ id }) => id)).toEqual(all.map(({ id }) => id));
    expect(found.offers).toEqual([transfer]);
  });
});

describe("My account (mocked Supabase RPCs)", () => {
  const now = Date.parse("2027-01-01T00:00:00Z");
  const booking = (n: number, starts_at: string) => ({
    id: id(n),
    event_title: `Booking ${n}`,
    venue_name: "Hall",
    starts_at,
    confirmed_at: "2026-12-01T00:00:00Z",
  });
  const home = (functions: Record<string, unknown>) => {
    mocks.rpc.mockImplementation(async (name: string, args) => {
      const found = functions[name];
      const data = typeof found === "function" ? found(args) : found;
      return data === undefined
        ? { data: null, error: { code: "PGRST202", message: "" } }
        : { data, error: null };
    });
    return accountHome(
      {
        viewer: { id: "1", email: "a@example.com", roles: ["customer"] },
        db: { rpc: mocks.rpc },
      } as never,
      now,
    );
  };
  const quiet = { list_waitlist: [], notification_inbox: [] };
  it("picks the next event from what was bought and what was given", async () => {
    mocks.events.mockResolvedValue({ id: id(3), status: "published" });
    const bookings = [
      booking(20, "2027-01-10T13:00:00Z"),
      booking(21, "2027-03-01T13:00:00Z"),
    ];
    const functions = {
      ...quiet,
      confirmed_bookings: bookings,
      received_tickets: { offers: [transfer], tickets: [ticket] },
      // Nothing is left of the first booking: its ticket was passed on.
      booking_tickets: ({ p_booking }: { p_booking: string }) => [
        { ...ticket, status: p_booking === id(20) ? "passed_on" : "valid" },
      ],
    };
    const found = await home(functions);
    expect(found.next?.booking).toMatchObject({
      session_id: id(4),
      from: ["Nusrat Jahan"],
    });
    // A holder's event is found by its own id, not through a booking.
    expect(found.next?.look).toMatchObject({ id: id(3) });
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "reservation",
      expect.anything(),
    );
    expect(found.ticketOffers).toEqual([transfer]);
    expect(found.offers).toEqual([]);
    expect(JSON.stringify(found)).not.toContain(ticket.code);
  });
  it("is as before without the migration", async () => {
    const found = await home({
      ...quiet,
      confirmed_bookings: [booking(20, "2027-01-10T13:00:00Z")],
      booking_tickets: [{ ...ticket, transfer: undefined }],
    });
    expect(found.next?.booking).toMatchObject({ id: id(20) });
    expect(found.ticketOffers).toEqual([]);
  });
  it("does not call it empty when what was given cannot be read", async () => {
    const found = await home({
      ...quiet,
      confirmed_bookings: [],
      received_tickets: null,
    });
    expect(found.next).toBeUndefined();
    expect(found.ticketOffers).toBeUndefined();
    expect(found.unread).toEqual([]);
  });
});
