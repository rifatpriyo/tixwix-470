import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ context: vi.fn(), rpc: vi.fn() }));
vi.mock("@/services/context", () => ({ requestContext: mocks.context }));

import { assignSeating, seatingLayout } from "@/controllers/reservations";
import { fromTemplate, layoutBody } from "@/lib/seating";

const origin = "https://tixwix.example";
const event = "11111111-1111-4111-8111-111111111111";
const category = "22222222-2222-4222-8222-222222222222";
const saved = { event_id: event, version: 4, sections: [] };
const layout = layoutBody({
  ...fromTemplate("club", [{ id: category, name: "Regular", price: "500" }])!,
});
const put = (data: unknown, from = origin) =>
  assignSeating(
    new Request(`${origin}/api/host/events/${event}/seating`, {
      method: "PUT",
      headers: { "content-type": "application/json", origin: from },
      body: JSON.stringify(data),
    }),
    event,
  );
const read = () =>
  seatingLayout(new Request(`${origin}/api/host/events/x/seating`), event);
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
  mocks.rpc.mockResolvedValue({ data: saved, error: null });
  as("customer", "host");
});
afterEach(() => vi.unstubAllEnvs());

describe("saving a hall (mocked Supabase RPCs)", () => {
  it("sends the whole layout and answers with the saved one", async () => {
    const response = await put({ version: 3, layout });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ seating: saved });
    expect(mocks.rpc).toHaveBeenCalledWith("save_seating", {
      p_event: event,
      p_version: 3,
      p_layout: layout,
    });
  });
  it("still takes the older body with one section", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const old = { version: 3, category_id: category, rows: 4, columns: 6 };
    const response = await put(old);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: "Seating saved. Refresh the event and submit it for review.",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("assign_seating", {
      p_event: event,
      p_version: 3,
      p_category: category,
      p_rows: 4,
      p_columns: 6,
    });
  });
  it.each([
    ["no version", { layout }],
    ["no sections", { version: 3, layout: { ...layout, sections: [] } }],
    ["an unknown room", { version: 3, layout: { ...layout, room: "ship" } }],
    [
      "27 rows",
      {
        version: 3,
        layout: {
          ...layout,
          sections: [{ ...layout.sections[0], rows: 27 }],
        },
      },
    ],
    ["nothing useful", { version: 3, layout: null }],
  ])("does not ask the database about %s", async (_, input) => {
    expect((await put(input)).status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("passes on what the database says about a layout, and nothing else", async () => {
    refuse("22023", "A hall can have up to 600 seats.");
    const rule = await put({ version: 3, layout });
    expect(rule.status).toBe(422);
    expect((await rule.json()).error).toBe("A hall can have up to 600 seats.");
    refuse("22023", "cannot get array length of a scalar");
    expect((await (await put({ version: 3, layout })).json()).error).toBe(
      "Check the ticket selection or seating layout.",
    );
  });
  it("says that a hall with bookings stays", async () => {
    refuse("PT409", "Layout has reservation history and cannot be replaced");
    const response = await put({ version: 3, layout });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/already held or booked/);
  });
  it("needs a host, and a request from this site", async () => {
    as("customer");
    expect((await put({ version: 3, layout })).status).toBe(403);
    as("host");
    expect(
      (await put({ version: 3, layout }, "https://evil.example")).status,
    ).toBe(403);
    mocks.context.mockResolvedValue(null);
    expect((await put({ version: 3, layout })).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("explains itself where the migration is missing", async () => {
    refuse("PGRST202");
    const response = await put({ version: 3, layout });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/cannot store halls/);
  });
});

describe("reading a hall (mocked Supabase RPCs)", () => {
  it("answers with the layout", async () => {
    const response = await read();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ seating: saved });
    expect(mocks.rpc).toHaveBeenCalledWith("seating_layout", {
      p_event: event,
    });
  });
  it("answers null where the migration is missing", async () => {
    refuse("PGRST202");
    expect(await (await read()).json()).toEqual({ seating: null });
  });
  it("leaves it to the database who may read it", async () => {
    refuse("42501");
    expect((await read()).status).toBe(403);
    mocks.context.mockResolvedValue(null);
    expect((await read()).status).toBe(401);
  });
});
