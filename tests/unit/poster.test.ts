import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
vi.mock("@/services/context", () => ({ requestContext: vi.fn() }));
vi.mock("@/services/events", () => ({
  publicEvents: vi.fn(),
  EventService: class {},
}));
import { publicEvents } from "@/services/events";
import { posterImage } from "@/controllers/events";

const id = "11111111-1111-4111-8111-111111111111";
const get = (query = "") =>
  posterImage(
    new Request(`http://localhost:3000/api/event-posters/${id}${query}`),
    id,
  );
let stored: Blob;
function publish(event: unknown) {
  vi.mocked(publicEvents).mockReturnValue({
    find: async () => event,
    db: {
      storage: { from: () => ({ download: async () => ({ data: stored }) }) },
    },
  } as unknown as ReturnType<typeof publicEvents>);
}
beforeEach(async () => {
  const png = await sharp({
    create: { width: 1600, height: 1000, channels: 3, background: "#116957" },
  })
    .png()
    .toBuffer();
  stored = new Blob([new Uint8Array(png)], { type: "image/png" });
  publish({ id, version: 7, poster: "host/event/poster.png" });
});

describe("poster images (mocked storage)", () => {
  it("resizes to an allowed width and refuses any other", async () => {
    const small = await get("?w=320");
    expect(small.headers.get("content-type")).toBe("image/webp");
    const image = Buffer.from(await small.arrayBuffer());
    expect((await sharp(image).metadata()).width).toBe(320);
    for (const query of ["?w=321", "?w=0", "?w=", "?w=abc", "?w=99999"])
      expect((await get(query)).status).toBe(422);
  });
  it("keeps the original for clients that send no width", async () => {
    const original = await get();
    expect(original.headers.get("content-type")).toBe("image/png");
    expect((await original.arrayBuffer()).byteLength).toBe(stored.size);
  });
  it("lets only the browser keep only the current version", async () => {
    expect((await get("?v=7&w=640")).headers.get("cache-control")).toBe(
      "private, max-age=86400",
    );
    for (const query of ["", "?v=6", "?v=8&w=640", "?v=07"])
      expect((await get(query)).headers.get("cache-control")).toContain(
        "no-store",
      );
  });
  it("still refuses a poster the caller cannot read", async () => {
    publish(null);
    const response = await get("?v=7&w=640");
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("serves the stored file when it cannot be decoded", async () => {
    stored = new Blob(["not an image"], { type: "image/png" });
    const response = await get("?w=320");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("not an image");
  });
});
