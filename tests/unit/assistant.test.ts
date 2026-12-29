import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  find: vi.fn(),
  catalogue: vi.fn(),
}));
vi.mock("@/services/context", () => ({
  requestContext: mocks.context,
  pageContext: mocks.context,
}));
vi.mock("@/services/events", () => ({
  publicEvents: () => ({ find: mocks.find, catalogue: mocks.catalogue }),
}));

import { askAssistant } from "@/controllers/assistant";
import { showsAssistant } from "@/services/assistant";
import { fakeDeepSeek } from "../support/fake-deepseek.mjs";

// The server side of the chat, with a made-up database and tests/support/
// fake-deepseek.mjs on this computer in place of DeepSeek.
const origin = "http://localhost:3000";
const id = (n: number) =>
  `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const [event, session, category, booking, ticket, refund] = [
  1, 2, 3, 4, 5, 6,
].map(id);
const email = "nusrat@example.com";
const ticketCode = "0123456789ABCDEF0123456789ABCDEF";

/** What the fake answers with, one after the other. The last one stays. */
let replies: (string | number)[] = [];
let model: Awaited<ReturnType<typeof fakeDeepSeek>>;
beforeAll(async () => {
  model = await fakeDeepSeek(() =>
    replies.length > 1 ? replies.shift()! : replies[0],
  );
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await model.close();
});

const refuse = { data: null, error: { code: "P0002", message: "No." } };
const answers: Record<string, (args: Record<string, unknown>) => unknown> = {
  ask_assistant: () => ({
    data: {
      refund_policy: { cutoff_hours: 24, refund_percent: 80 },
      free: [{ session_id: session, category_id: category, free: 7 }],
      entries: [
        { kind: "rule", title: "Bags", body: `Small bags only. ${email}` },
      ],
    },
  }),
  // As the database: only the booking of the person who asks.
  reservation: ({ p_id }) =>
    p_id === booking ? { data: { event_id: event, items: [] } } : refuse,
  booking_care: ({ p_booking }) =>
    p_booking === booking
      ? {
          data: {
            mode: "voluntary",
            schedule: null,
            effective_start: "2099-12-20T13:00:00Z",
            terms: { cutoff_hours: 24, refund_percent: 80 },
            options: [
              {
                id: ticket,
                label: "Main A1",
                paid_minor: 50000,
                refund_minor: 40000,
                eligible: true,
                reason: null,
              },
            ],
            refunds: [
              {
                id: refund,
                booking_id: booking,
                amount_minor: 40000,
                state: "failed",
                created_at: "2099-01-01T00:00:00Z",
                items: [{ ticket_id: ticket, amount_minor: 40000 }],
                history: [{ provider_reference: id(7) }],
              },
            ],
          },
        }
      : refuse,
  booking_complaints: ({ p_booking }) =>
    p_booking === booking
      ? { data: [{ number: 1001, topic: "event", state: "open" }] }
      : refuse,
};
const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => ({
  error: null,
  ...(answers[name](args) as object),
}));
const db = { rpc } as never;

beforeEach(() => {
  vi.stubEnv("APP_URL", origin);
  vi.stubEnv("DEEPSEEK_API_KEY", "not-a-real-key");
  vi.stubEnv("DEEPSEEK_API_URL", model.url);
  vi.stubEnv("DEEPSEEK_MODEL", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockClear();
  model.calls.length = 0;
  mocks.context.mockResolvedValue({
    db,
    viewer: { id: id(8), email, roles: ["customer"] },
  });
  mocks.catalogue.mockResolvedValue({ events: [], total: 0, pageSize: 12 });
  mocks.find.mockResolvedValue({
    id: event,
    host_id: id(9),
    slug: "night",
    title: "Night of Songs",
    description: "Three hours of folk songs.",
    category: "concert",
    organizer_name: "Rafiq Uddin",
    venue: { name: "Meghna Hall", address: "Road 1", city: "Dhaka" },
    sessions: [
      {
        id: session,
        starts_at: "2099-12-20T13:00:00Z",
        ends_at: "2099-12-20T15:00:00Z",
      },
    ],
    tickets: [{ id: category, name: "Standing", price_minor: 50000 }],
  });
});
const says = (answer: string, sources: unknown[], suggestion = "none") =>
  JSON.stringify({ answer, sources, suggestion });
async function ask(data: object) {
  const reply = await askAssistant(
    new Request(`${origin}/api/events/night/assistant`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ question: "Where is it?", ...data }),
    }),
    "night",
  );
  return { status: reply.status, body: await reply.json() };
}
type Sent = { sources: { number: number; title: string; text: string }[] };
const sent = (): Sent => JSON.parse(model.calls[0].body.messages[1].content);

it("asks the right model without thinking, and sends nothing personal", async () => {
  replies = [says("At Meghna Hall.", [2])];
  const { status, body } = await ask({
    question: `I am ${email}, booking ${booking}, ticket ${ticketCode}. Where?`,
    earlier: [{ from: "customer", text: `Write to ${email}` }],
    booking,
  });
  expect(status).toBe(200);
  expect(body).toEqual({
    answer: "At Meghna Hall.",
    sources: ["Venue"],
    suggestion: "none",
  });
  expect(model.calls).toHaveLength(1);
  const [{ body: request, authorization }] = model.calls;
  expect(authorization).toBe("Bearer not-a-real-key");
  expect(request).toMatchObject({
    model: "deepseek-flash",
    thinking: { type: "disabled" },
    response_format: { type: "json_object" },
    max_tokens: 700,
  });
  // What it needs is there.
  const { sources } = sent();
  expect(sources.map(({ number }) => number)).toEqual(
    sources.map((_, index) => index + 1),
  );
  const text = JSON.stringify(sources);
  for (const fact of [
    "7 × Standing",
    "BDT 500",
    "80%",
    "Small bags only",
    "Ticket Main A1",
    "failed",
    "Case 1001",
  ])
    expect(text).toContain(fact);
  const everything = JSON.stringify(request);
  for (const secret of [
    email,
    "Rafiq",
    ticketCode,
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(id),
  ])
    expect(everything).not.toContain(secret);
});

it("drops the numbers of sources that were not sent", async () => {
  replies = [says("Small bags only.", [6, 6, 99, 0, "x"])];
  expect((await ask({})).body.sources).toEqual(["Bags"]);
});

it("does not show an answer without a source", async () => {
  replies = [says("The singer was born in 1970.", [99], "none")];
  expect(await ask({ question: "How old is the singer?" })).toEqual({
    status: 200,
    body: { answer: null, sources: [], suggestion: "complaint" },
  });
});

it("gives and sends nothing about somebody else's booking", async () => {
  replies = [says("No.", [1])];
  expect(await ask({ booking: id(44) })).toMatchObject({
    status: 404,
    body: { code: "NOT_FOUND" },
  });
  expect(model.calls).toEqual([]);
  // And it did not count as a question.
  expect(rpc.mock.calls.map(([name]) => name)).not.toContain("ask_assistant");
});

it("tries a broken answer once more, and says when the model is away", async () => {
  replies = ["", says("At Meghna Hall.", [2])];
  expect((await ask({})).status).toBe(200);
  expect(model.calls).toHaveLength(2);
  replies = ["{ not json"];
  expect(await ask({})).toMatchObject({ status: 502 });
  // Out of credit.
  replies = [402];
  expect(await ask({})).toEqual({
    status: 503,
    body: {
      error: "The assistant is not available right now.",
      code: "ASSISTANT_UNAVAILABLE",
    },
  });
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
    "not-a-real-key",
  );
});

/** Two events of the public catalogue. */
const listed = () => {
  const one = (n: number, title: string, category: string) => ({
    id: id(n),
    host_id: id(9),
    slug: `event-${n}`,
    title,
    category,
    description: `All about ${title}.`,
    organizer_name: "Rafiq Uddin",
    venue: { name: "Padma Hall", address: "Road 2", city: "Sylhet" },
    sessions: [
      { id: id(n + 1), starts_at: "2099-11-01T13:00:00Z", ends_at: null },
    ],
    tickets: [{ id: id(n + 2), name: "Floor", price_minor: 30000 }],
    next_session: "2099-11-01T13:00:00Z",
    starting_price: 30000,
    booking: "open",
  });
  return {
    events: [
      one(20, "Laugh Out Loud", "comedy"),
      one(30, "Winter Jazz", "concert"),
    ],
    total: 2,
    pageSize: 12,
  };
};
async function askAnywhere(data: object) {
  const reply = await askAssistant(
    new Request(`${origin}/api/assistant`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(data),
    }),
  );
  return { status: reply.status, body: await reply.json() };
}

it("answers about the events that are on, from any page", async () => {
  mocks.catalogue.mockResolvedValue(listed());
  replies = [says("Winter Jazz is on 1 November, sir.", [1])];
  const { status, body } = await askAnywhere({
    question: "How much is it?",
    earlier: [
      { from: "customer", text: "Tell me about winter jazz" },
      { from: "assistant", text: "It is a concert." },
    ],
  });
  expect(status).toBe(200);
  // The event of the question before, and a button that opens it.
  expect(body).toMatchObject({
    sources: ["Winter Jazz: About this event"],
    events: [{ title: "Winter Jazz", slug: "event-30" }],
  });
  expect(rpc).toHaveBeenCalledWith("ask_assistant", {
    p_event: id(30),
    p_question: "How much is it? Tell me about winter jazz",
  });
  const text = JSON.stringify(model.calls[0].body);
  expect(text).toContain("Laugh Out Loud");
  for (const secret of ["Rafiq", ...[9, 20, 30, 31, 32].map(id)])
    expect(text).not.toContain(secret);
  expect(mocks.find).not.toHaveBeenCalled();
});

it("is polite without the model, and without counting a question", async () => {
  expect((await ask({ question: "Hello!" })).body).toEqual({
    answer: "Hello sir, how can I help you?",
    sources: [],
    suggestion: "none",
  });
  expect((await ask({ question: "ধন্যবাদ" })).body.answer).toContain("স্যার");
  expect(model.calls).toEqual([]);
  expect(rpc).not.toHaveBeenCalled();
  // The model only says what kind it is. Its own words are not shown.
  replies = [says("I am made by Somebody Ltd.", [], "about_me")];
  const { answer } = (await ask({ question: "Which AI are you?" })).body;
  expect(answer).toContain("I am the TixWix assistant");
  expect(answer).not.toContain("Somebody");
});

it("may ask back, but not say a fact that way", async () => {
  replies = [says("Which showtime do you mean, sir?", [], "clarify")];
  expect((await ask({})).body.answer).toBe("Which showtime do you mean, sir?");
  for (const fact of ["It is free.", "Did you know it costs BDT 5?"]) {
    replies = [says(fact, [], "clarify")];
    expect((await ask({})).body.answer).toBeNull();
  }
});

it("is not there without a key", async () => {
  vi.stubEnv("DEEPSEEK_API_KEY", "");
  expect(await showsAssistant(db)).toBe(false);
  expect(await ask({})).toMatchObject({ status: 503 });
  expect(rpc).not.toHaveBeenCalled();
});
