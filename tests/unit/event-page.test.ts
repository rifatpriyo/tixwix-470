import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/services/context", () => ({ requestContext: vi.fn() }));
vi.mock("@/services/events", () => ({
  publicEvents: vi.fn(),
  EventService: class {},
}));
import { eventCalendar } from "@/controllers/events";
import { contrast, posterAccent, posterGround } from "@/lib/accent";
import { publicEvents } from "@/services/events";

const paint = (
  ...colours: [r: number, g: number, b: number, count: number][]
) =>
  colours.flatMap(([r, g, b, count]) =>
    Array.from({ length: count }, () => [r, g, b, 255]).flat(),
  );
const rgb = (hex: string) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

describe("poster accent", () => {
  it("finds the poster's colour and always reads as text", () => {
    // Every hue, very dark, so each one has to be lightened a different amount.
    for (const [r, g, b] of [
      [90, 0, 0],
      [80, 60, 0],
      [0, 70, 0],
      [0, 60, 70],
      [0, 0, 110],
      [70, 0, 90],
    ]) {
      const accent = posterAccent(paint([r, g, b, 200], [10, 10, 10, 800]))!;
      expect(contrast(accent, posterGround)).toBeGreaterThanOrEqual(4.5);
      const found = rgb(accent);
      expect(found.indexOf(Math.max(...found))).toBe(
        [r, g, b].indexOf(Math.max(r, g, b)),
      );
    }
  });
  it("picks the strong colour over a larger dull one", () => {
    const [r, , b] = rgb(
      posterAccent(paint([90, 100, 120, 600], [240, 60, 40, 300]))!,
    );
    expect(r).toBeGreaterThan(b);
  });
  it("leaves black, white and gray posters to the category colour", () => {
    expect(
      posterAccent(paint([0, 0, 0, 500], [255, 255, 255, 500])),
    ).toBeNull();
    expect(posterAccent(paint([128, 128, 128, 900]))).toBeNull();
    // A few stray red pixels are not a poster's colour.
    expect(posterAccent(paint([30, 30, 30, 990], [255, 0, 0, 10]))).toBeNull();
  });
});

const first = "11111111-1111-4111-8111-111111111111";
const second = "22222222-2222-4222-8222-222222222222";
const canceled = "33333333-3333-4333-8333-333333333333";
const event = {
  slug: "event-1",
  title: "মেঘের পরে রোদ, বর্ষার গান ও কবিতার এক সন্ধ্যা; পর্ব ১",
  organizer_name: "Rooftop Sessions",
  updated_at: "2026-12-01T04:00:00+00:00",
  venue: { name: "Hall, Upstairs", address: "12 Road", city: "Dhaka" },
  // Out of order, as the database may return them.
  sessions: [
    {
      id: second,
      starts_at: "2099-12-21T13:00:00+00:00",
      ends_at: "2099-12-21T15:00:00+00:00",
      canceled_at: null,
    },
    {
      id: first,
      starts_at: "2099-12-20T13:00:00+00:00",
      ends_at: "2099-12-20T15:00:00+00:00",
      canceled_at: null,
    },
    {
      id: canceled,
      starts_at: "2099-12-19T13:00:00+00:00",
      ends_at: "2099-12-19T15:00:00+00:00",
      canceled_at: "2026-12-02T00:00:00+00:00",
    },
  ],
};
const calendar = (query = "") =>
  eventCalendar(
    new Request(`http://localhost:3000/api/events/event-1/calendar${query}`),
    "event-1",
  );
describe("calendar file (mocked repository)", () => {
  beforeEach(() => {
    vi.mocked(publicEvents).mockReturnValue({
      find: async () => event,
    } as unknown as ReturnType<typeof publicEvents>);
  });
  it("describes the next open session in valid iCalendar", async () => {
    const response = await calendar();
    expect(response.headers.get("content-type")).toContain("text/calendar");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();
    const lines = text.split("\r\n");
    for (const line of lines)
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(text).not.toContain("\uFFFD");
    const whole = text.replaceAll("\r\n ", "");
    expect(whole).toContain("DTSTART:20991220T130000Z");
    expect(whole).toContain("DTEND:20991220T150000Z");
    expect(whole).toContain(`UID:${first}@tixwix`);
    expect(whole).toContain(
      `SUMMARY:${event.title.replace(",", "\\,").replace(";", "\\;")}`,
    );
    expect(whole).toContain("LOCATION:Hall\\, Upstairs\\, 12 Road\\, Dhaka");
    expect(whole).toContain("URL:http://localhost:3000/events/event-1");
  });
  it("uses the asked session, but never a canceled or unknown one", async () => {
    expect(await (await calendar(`?session=${second}`)).text()).toContain(
      "DTSTART:20991221T130000Z",
    );
    expect((await calendar(`?session=${canceled}`)).status).toBe(404);
    expect(
      (await calendar(`?session=${first.replaceAll("1", "9")}`)).status,
    ).toBe(404);
    expect((await calendar("?session=1")).status).toBe(422);
  });
  it("is not available for an event the public cannot see", async () => {
    vi.mocked(publicEvents).mockReturnValue({
      find: async () => null,
    } as unknown as ReturnType<typeof publicEvents>);
    expect((await calendar()).status).toBe(404);
  });
});
