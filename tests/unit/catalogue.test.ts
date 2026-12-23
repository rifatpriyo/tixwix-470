import { describe, expect, it } from "vitest";
import {
  activeFilters,
  catalogueHref,
  dateRange,
  needsFullSearch,
} from "@/lib/catalogue";
import { catalogueSchema } from "@/lib/event-schemas";
import { dhakaDay, dhakaTime, fromPrice } from "@/lib/events";
import { EventRepository } from "@/repositories/events";

const parse = (query: Record<string, string> = {}) =>
  catalogueSchema.parse(query);
const on = (when: "today" | "weekend" | "week", time: string) =>
  dateRange({ date: "", when }, Date.parse(time));

describe("quick dates", () => {
  it("uses the Dhaka day, not the server's", () => {
    // 19:00 UTC on Wednesday is already Thursday in Dhaka.
    expect(on("today", "2026-12-23T19:00:00Z")).toEqual({
      from: "2026-12-24",
      to: "2026-12-24",
    });
    expect(on("week", "2026-12-29T10:00:00Z")).toEqual({
      from: "2026-12-29",
      to: "2027-01-04",
    });
  });
  it("treats Friday and Saturday as the weekend", () => {
    const friday = { from: "2026-12-25", to: "2026-12-26" };
    // Sunday to Friday all point at the same coming weekend.
    for (const date of [20, 21, 22, 23, 24, 25])
      expect(on("weekend", `2026-12-${date}T12:00:00+06:00`)).toEqual(friday);
    expect(on("weekend", "2026-12-26T12:00:00+06:00")).toEqual({
      from: "2026-12-26",
      to: "2026-12-26",
    });
  });
  it("lets a typed date win", () => {
    expect(dateRange(parse({ date: "2099-12-20", when: "week" }))).toEqual({
      from: "2099-12-20",
      to: "2099-12-20",
    });
    expect(dateRange(parse())).toBeNull();
  });
});

describe("catalogue addresses", () => {
  it("accepts the empty fields a plain HTML form sends", () => {
    const empty = parse({
      q: "",
      category: "",
      location: "",
      date: "",
      when: "",
      min: "",
      max: "",
      available: "",
    });
    expect(empty).toEqual(parse());
    expect(catalogueHref("/events", empty)).toBe("/events");
  });
  it("round-trips every filter and restarts paging when one changes", () => {
    const filters = parse({
      q: "রোদ",
      category: "concert",
      when: "week",
      min: "0",
      max: "499.50",
      available: "1",
      sort: "price",
      page: "3",
    });
    const href = catalogueHref("/events", filters, { page: filters.page });
    expect(
      parse(Object.fromEntries(new URL(href, "http://x").searchParams)),
    ).toEqual(filters);
    expect(catalogueHref("/events", filters, { min: null, max: null })).toBe(
      "/events?q=%E0%A6%B0%E0%A7%8B%E0%A6%A6&category=concert&when=week&available=1&sort=price",
    );
  });
  it("rejects prices that make no sense", () => {
    for (const query of [
      { min: "-1" },
      { max: "lots" },
      { min: "500", max: "200" },
      { sort: "random" },
      { when: "someday" },
    ])
      expect(catalogueSchema.safeParse(query).success).toBe(false);
  });
  it("names each active filter and how to remove it", () => {
    const filters = parse({
      category: "comedy",
      date: "2099-12-20",
      max: "500",
      available: "1",
    });
    expect(activeFilters(filters).map(({ value }) => value)).toEqual([
      "Comedy",
      "Sun 20 Dec 2099",
      "Up to BDT 500",
      "Tickets available",
    ]);
    const left = activeFilters(filters).reduce(
      (rest, { without }) => ({ ...rest, ...without }),
      filters,
    );
    expect(left).toEqual(parse());
  });
});

describe("dates and prices on cards", () => {
  it("shows Dhaka time and the year only when it helps", () => {
    const year = new Date().getUTCFullYear();
    expect(dhakaDay("2099-12-19T18:30:00Z")).toBe("Sun 20 Dec 2099");
    expect(dhakaDay(`${year}-06-15T12:00:00Z`)).toMatch(/^\w{3} 15 Jun$/);
    expect(dhakaTime("2099-12-19T18:30:00Z")).toBe("00:30");
  });
  it("says Free only when every ticket is", () => {
    const tickets = (...prices: number[]) => ({
      starting_price: Math.min(...prices),
      tickets: prices.map((price_minor, i) => ({
        id: String(i),
        name: "",
        price_minor,
        capacity: 1,
      })),
    });
    expect(fromPrice(tickets(0))).toBe("Free");
    expect(fromPrice(tickets(0, 5000))).toBe("From BDT 0");
    expect(fromPrice(tickets(50000))).toBe("From BDT 500");
    expect(fromPrice({ starting_price: null, tickets: [] })).toBe(
      "Price not set",
    );
  });
});

describe("a database without browse_events (mocked client)", () => {
  it("falls back to the old search and says so", async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const db = {
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push([name, args]);
        return name === "browse_events"
          ? { data: null, error: { code: "PGRST202" } }
          : { data: { events: [], total: 0, page: 1, pageSize: 12 } };
      },
    };
    const repository = new EventRepository(db as never);
    const filters = parse({ when: "week", max: "500" });
    expect(needsFullSearch(filters)).toBe(true);
    expect(await repository.catalogue(filters)).toMatchObject({
      full_filters: false,
    });
    expect(calls.map(([name]) => name)).toEqual([
      "browse_events",
      "search_events",
    ]);
    // A week cannot be asked for as one day, so no date is sent at all.
    expect(calls[1][1]).toMatchObject({ p_date: null });

    // It does not try the missing function again straight away, and a single
    // day still works with the old search.
    calls.length = 0;
    await repository.catalogue(parse({ date: "2099-12-20" }));
    expect(calls).toEqual([
      ["search_events", expect.objectContaining({ p_date: "2099-12-20" })],
    ]);
  });
});
