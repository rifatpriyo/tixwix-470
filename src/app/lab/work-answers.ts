import { submissionSchema } from "@/lib/event-schemas";
import { fieldErrors } from "@/lib/errors";
import { eventInput, type EventInput } from "@/lib/events";
import type { CheckInResult } from "@/lib/checkout";
import {
  labDraft,
  labLists,
  labEvents,
  labOffer,
  labTransfer,
} from "./fixtures";
import {
  decisionSchema,
  ratingSchema,
  reportRatingSchema,
} from "@/lib/rating-schemas";
import type { OwnRating } from "@/lib/ratings";
import {
  labChanged,
  labFirstCase,
  labVisits,
  ownInLab,
} from "./review-fixtures";
import { inviteSchema } from "@/lib/guest-schemas";
import { payoutAccountSchema, settlementSchema } from "@/lib/payout-schemas";
import { labInvitation } from "./guest-fixtures";
import { labEarnings, labSettlements } from "./payout-fixtures";
import { offerSchema } from "@/lib/transfer-schemas";
import type { LayoutInput, SeatingLayout } from "@/lib/seating";
import { answered, type Transfer } from "@/lib/transfers";

const json = (data: unknown, status = 200) =>
  Promise.resolve(Response.json(data, { status }));

/** What the editor saved last on this screen. */
let draft: EventInput | null = null;
/** The version that save led to. Asking with an older one is refused. */
let newest = 0;
/** Tickets that the lab's door has let in, and when. */
let inside = new Map<string, string>();
/** Whether the author has changed the review that an administrator reads. */
let changed = false;
export function resetWork() {
  changed = false;
  draft = null;
  newest = 0;
  inside = new Map();
}

/** The lab's door goes by the first letter of a code:
    A lets one person in, S is for another session, X is not valid, T was passed
    on to somebody else, N gets no answer and then turns out to have been let in,
    E is an error. */
function door(code: string) {
  const known = code.trim().toUpperCase();
  const answer = (result: CheckInResult) => json({ result });
  const at = inside.get(known);
  // A code with B in second place is a ticket for the balcony.
  const seat = known[1] === "B" && {
    label: "Balcony B7",
    category_name: "Balcony seat",
  };
  if (at)
    return answer({ status: "already_checked_in", checked_in_at: at, ...seat });
  if (known.startsWith("S")) return answer({ status: "wrong_session" });
  if (known.startsWith("E"))
    return json({ error: "Session unavailable." }, 404);
  if (known.startsWith("T"))
    return answer({ status: "invalid", reason: "transferred" });
  if (!/^[AN]/.test(known)) return answer({ status: "invalid" });
  const now = new Date().toISOString();
  inside.set(known, now);
  return known.startsWith("N")
    ? Promise.reject(new TypeError("Failed to fetch"))
    : answer({ status: "accepted", checked_in_at: now, ...seat });
}

/** Offers of a ticket. An address that starts with "refused" is not taken, and
    one that starts with "slow" gets no answer. `?late=accepted`, or another state,
    is how an offer had already ended when somebody takes it back or answers. */
function transfers(path: string, sent: { email?: string; action?: string }) {
  const [, id] = path.match(/^\/api\/(?:tickets|transfers)\/([^/]+)/)!;
  // The offer of ticket 3 has the number 3 too.
  const number = Number(id.slice(-12));
  const answer = (transfer: ReturnType<typeof labTransfer>, status: number) => {
    // The page gets this from the database, a moment after the answer. In the
    // lab, LabTicketPage listens to it.
    setTimeout(
      () =>
        window.dispatchEvent(
          new CustomEvent("lab:transfer", { detail: transfer }),
        ),
      100,
    );
    return json({ transfer }, status);
  };
  if (path.startsWith("/api/transfers/")) {
    const late = new URLSearchParams(window.location.search).get("late") as
      Transfer["state"] | null;
    if (sent.action === "accept" || sent.action === "decline")
      return json({
        transfer: labOffer(
          late ?? answered[sent.action as "accept"],
          "recipient",
        ),
      });
    return answer(labTransfer(number, "", late ?? "canceled"), 200);
  }
  const checked = offerSchema.safeParse(sent);
  if (!checked.success)
    return json(
      {
        error: "Check the highlighted fields.",
        fields: fieldErrors(checked.error.issues),
      },
      422,
    );
  const { email } = checked.data;
  if (email.startsWith("slow")) return new Promise<Response>(() => {});
  if (email.startsWith("refused"))
    return json(
      {
        error:
          "You have offered this ticket five times in a day. Try again tomorrow.",
      },
      409,
    );
  return answer(labTransfer(number, email.toLowerCase()), 201);
}

/** A review. One that starts with "refused" is not taken, and one that starts
    with "slow" gets no answer. */
function review(sent: unknown) {
  const checked = ratingSchema.safeParse(sent);
  if (!checked.success)
    return json(
      {
        error: "Check the highlighted fields.",
        fields: fieldErrors(checked.error.issues),
      },
      422,
    );
  const { event_id, stars, body } = checked.data;
  if (body.startsWith("slow")) return new Promise<Response>(() => {});
  if (body.startsWith("refused"))
    return json({ error: "You can review this event when it is over." }, 409);
  const now = new Date().toISOString();
  const saved: OwnRating = {
    id: event_id,
    stars,
    body,
    created_at: now,
    updated_at: now,
    hidden_reason: null,
  };
  // The page gets this from the database, a moment after the answer. In the lab,
  // LabReviews listens to it.
  setTimeout(
    () =>
      window.dispatchEvent(
        new CustomEvent("lab:review", { detail: { event_id, review: saved } }),
      ),
    100,
  );
  return json({ review: saved });
}

/** A report of a review. The note picks the answer, as for a review itself. */
function reported(sent: unknown) {
  const { note } = reportRatingSchema.parse(sent);
  if (note.startsWith("slow")) return new Promise<Response>(() => {});
  if (note.startsWith("signed out"))
    return json(
      { error: "Sign in to continue.", code: "UNAUTHENTICATED" },
      401,
    );
  if (note.startsWith("refused"))
    return json({ error: "This resource is unavailable." }, 404);
  return json({ reported: true });
}
/** A decision about a review. One is changed by its author meanwhile, and with
    `?late=1` another administrator is faster with the first. */
function decided(id: string, sent: unknown) {
  const { version } = decisionSchema.parse(sent);
  const tell = (detail: object) =>
    setTimeout(
      () => window.dispatchEvent(new CustomEvent("lab:case", { detail })),
      100,
    );
  if (id === labChanged.id && !changed) {
    changed = true;
    tell(labChanged);
    return json(
      { error: "The author changed this review. Read it again." },
      409,
    );
  }
  tell({ id });
  return id === labFirstCase && window.location.search.includes("late")
    ? json({ error: "Another administrator has already decided." }, 409)
    : json({ case: { id, version } });
}

/** Tells a stateful lab screen, a moment after the answer. */
const tellPage = (name: string, detail: object = {}) =>
  setTimeout(
    () => window.dispatchEvent(new CustomEvent(name, { detail })),
    100,
  );
/** An invitation. An address that starts with "refused" is not taken. */
function guests(path: string, sent: { action?: string }) {
  if (path.startsWith("/api/invitations/"))
    return json({
      invitation: labInvitation(
        sent.action === "accept" ? "accepted" : "declined",
      ),
    });
  if (path.startsWith("/api/host/invitations/")) {
    const id = path.split("/").at(-1)!;
    tellPage("lab:guest", { id, state: "withdrawn" });
    return json({ invitation: { id, state: "withdrawn" } });
  }
  const checked = inviteSchema.safeParse(sent);
  if (!checked.success)
    return json(
      {
        error: "Check the highlighted fields.",
        fields: fieldErrors(checked.error.issues),
      },
      422,
    );
  const { email, ticket_limit, reply_by } = checked.data;
  if (email.startsWith("refused"))
    return json(
      { error: "Only 2 places are left to give away for this event." },
      409,
    );
  const invitation = {
    ...labInvitation("open", 0, 40, email),
    ticket_limit,
    reply_by,
  };
  tellPage("lab:guest", invitation);
  return json({ invitation }, 201);
}
/** A payout. With `?late=1` another administrator is faster. */
function settled(id: string, sent: unknown) {
  const checked = settlementSchema.safeParse(sent);
  if (!checked.success)
    return json(
      {
        error: "Check the highlighted fields.",
        fields: fieldErrors(checked.error.issues),
      },
      422,
    );
  tellPage("lab:settlement", { id });
  return window.location.search.includes("late")
    ? json({ error: "This payout has already been decided." }, 409)
    : json({ settlement: labSettlements().find((one) => one.id === id) });
}

/** What the database makes of a hall: new prices get an id. */
function seating(id: string, { version, layout }: LayoutInput): SeatingLayout {
  const ids = layout.categories.map((one, n) => one.id ?? `1ab-new-${n}`);
  return {
    event_id: id,
    version,
    room: layout.room,
    preview: layout.room ?? "auditorium",
    locked: false,
    categories: layout.categories.map(({ name, price_minor }, index) => ({
      id: ids[index],
      name,
      price_minor,
      kind: "numbered",
      capacity: layout.sections
        .filter(({ category }) => category === index)
        .reduce((n, s) => n + s.rows * s.columns - s.blocked.length, 0),
    })),
    sections: layout.sections.map(({ category, ...one }) => ({
      ...one,
      category_id: ids[category],
    })),
  };
}

/** Answers the working pages: the editor, operations, promos, decisions, tickets
    to send, reviews and the door. The fixtures behind the page do not change. `?answer=409` or
    `?answer=offline` sets how every change ends. */
/** An assistant that knows a few words. */
function assistant(question: string) {
  const has = (word: RegExp) => word.test(question.toLowerCase());
  const [answer, sources, suggestion, events] = has(/refund|money/)
    ? [
        "Sorry to hear that, sir. You can get BDT 400 back for each ticket until 24 hours before the start.",
        ["Your booking", "Refund policy of this event"],
        "refund",
      ]
    : has(/coming up|concert/)
      ? [
          `These are coming up, sir:\n${labEvents()
            .slice(0, 2)
            .map(({ title }) => title)
            .join("\n")}`,
          ["Upcoming events on TixWix"],
          "none",
          labEvents()
            .slice(0, 2)
            .map(({ title, slug }) => ({ title, slug })),
        ]
      : has(/when|where/)
        ? [
            "It starts at 7 pm in Meghna Hall, Dhaka, sir.",
            ["Venue", "Showtimes and free places"],
            "none",
          ]
        : [null, [], "complaint"];
  return json({ answer, sources, suggestion, events });
}

export function work(
  path: string,
  init?: RequestInit,
): Promise<Response> | null {
  const page = window.location;
  const asked = new URLSearchParams(page.search).get("answer");
  const sent = () => JSON.parse(String(init?.body));
  if (/^\/api\/(events\/[^/]+\/)?assistant$/.test(path))
    return asked === "offline"
      ? Promise.reject(new TypeError("No network"))
      : assistant(sent().question);
  const area = path.match(
    /^\/api\/(host\/events|host\/invitations|host\/payouts|host\/payout-account|invitations|manage\/events|admin|admission|notifications|tickets|transfers|me\/reviews|reviews)(\/|$)/,
  );
  if (!area) return null;
  if (asked === "offline") return Promise.reject(new TypeError("No network"));
  if (asked === "409")
    return json(
      { error: "Somebody else changed this first. Reload to see it." },
      409,
    );
  if (path === "/api/admission/check-in") return door(sent().code);
  if (path === "/api/me/reviews")
    return init?.body
      ? review(sent())
      : json({
          visits: [ownInLab(), ...labVisits()],
          page: 1,
          has_more: false,
        });
  if (path.startsWith("/api/reviews/")) return reported(sent());
  if (path.startsWith("/api/admin/reviews/"))
    return decided(path.split("/").at(-1)!, sent());
  if (/^\/api\/(host\/)?invitations\/|\/guests$/.test(path))
    return guests(path, sent());
  if (path === "/api/host/payout-account") {
    const checked = payoutAccountSchema.safeParse(sent());
    if (!checked.success)
      return json(
        {
          error: "Check the highlighted fields.",
          fields: fieldErrors(checked.error.issues),
        },
        422,
      );
    tellPage("lab:account", checked.data);
    return json({ account: checked.data });
  }
  if (path === "/api/host/payouts") {
    tellPage("lab:payout");
    const { payable } = labEarnings("usual").parts;
    return json({ payout: payable }, 201);
  }
  if (path.startsWith("/api/admin/settlements/"))
    return settled(path.split("/").at(-1)!, sent());
  if (/^\/api\/(tickets|transfers)\//.test(path))
    return transfers(path, sent());
  // Creating leads to the event's own page, which the lab does not have.
  if (path === "/api/host/events") return null;
  const event = path.match(/^\/api\/host\/events\/([^/]+)(\/\w+)?$/);
  if (!event) return json({ ok: true });
  const [, id, step] = event;
  const saved = (version: number, status = "draft") => {
    newest = version + 1;
    return json({ event: { id, version: newest, status } });
  };
  if (step === "/poster") return json({ path: `lab/${id}/poster.webp` });
  if (sent().version < newest)
    return json({ error: "This event has changed. Refresh first." }, 409);
  if (step === "/submit") {
    const input =
      draft ??
      eventInput(
        page.pathname.endsWith("/editor-draft")
          ? labDraft()
          : page.pathname.endsWith("/editor-lists")
            ? labLists()
            : labEvents()[0],
      );
    const checked = submissionSchema.safeParse(input);
    // As the database says it, for a hall that is called "Taken".
    if (checked.data?.hall === "Taken")
      return json(
        {
          error:
            "Hall conflict (Dhaka time). Overlapping another event in the same hall: 24 Dec 2099, 19:00.",
        },
        409,
      );
    return checked.success
      ? saved(sent().version, "pending_review")
      : json(
          {
            error: "Check the highlighted fields.",
            fields: fieldErrors(checked.error.issues),
          },
          422,
        );
  }
  if (step === "/seating" && sent().layout)
    return json({ message: "Seating saved.", seating: seating(id, sent()) });
  if (step) return json({ ok: true });
  draft = sent().data;
  return saved(sent().version);
}
