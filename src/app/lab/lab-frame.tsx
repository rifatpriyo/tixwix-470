"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect } from "react";
import {
  labEvents,
  labInventory,
  labSelection,
  type LabCheckout,
} from "./fixtures";
import { resetWork, work } from "./work-answers";
import { paymentMethod } from "@/lib/payment-methods";
import { saveSelection } from "@/lib/saved-selection";

/** The lab's own screens for the places in the workspace menu. */
const places: Record<string, string> = {
  "/dashboard": "account",
  "/dashboard/tickets": "my-tickets",
  "/dashboard/reviews": "my-reviews",
  "/dashboard/waitlist": "waitlist",
  "/dashboard/notifications": "inbox",
  "/dashboard/host-application": "host-application",
  "/host": "host",
  "/host/events/new": "editor-new",
  "/host/earnings": "earnings",
  "/host/complaints": "complaints",
  "/dashboard/points": "points",
  "/admin/complaints": "admin-complaints",
  "/check-in": "check-in",
  "/admin/events": "admin-events",
  "/admin/host-applications": "admin-applications",
  "/admin/reviews": "admin-reviews",
  "/admin/payments": "admin-payments",
  "/admin/post-purchase": "admin-refunds",
  "/admin/settlements": "settlements",
};
const lead = (path: string) =>
  places[path]
    ? `/lab/${places[path]}`
    : path.match(/^\/transfers\/1ab[^/]+$/)
      ? "/lab/offer-pending"
      : path.match(/^\/(checkout\/1ab[^/]+\/receipt)$/)
        ? "/lab/receipt"
        : path.match(/^\/(host\/earnings|admin\/settlements)\/1ab[^/]+$/)
          ? "/lab/payout"
          : path.match(/^\/tickets\/1ab[^/]+$/)
            ? "/lab/tickets-given"
            : path.match(/^\/host\/events\/1ab[^/]+$/)
              ? "/lab/editor"
              : path.match(/^\/host\/events\/1ab[^/]+\/operations$/)
                ? "/lab/operations"
                : path.match(/^\/manage\/events\/1ab[^/]+\/promos$/)
                  ? "/lab/promos"
                  : path.match(/^\/host\/events\/1ab[^/]+\/guests$/)
                    ? "/lab/guests"
                    : path.match(/^\/admin\/events\/1ab[^/]+$/)
                      ? "/lab/admin-event"
                      : path.match(/^\/admin\/host-applications\/1ab[^/]+$/)
                        ? "/lab/admin-application"
                        : null;

const json = (data: unknown, status = 200) =>
  Promise.resolve(Response.json(data, { status }));

/** Seats that another customer took while this screen was open. */
let gone: string[] = [];
/** Sets up what a screen needs before it appears. */
function prepare() {
  gone = [];
  resetWork();
  if (!window.location.pathname.endsWith("/event-seat-lost")) return;
  const { event, selection } = labSelection("D9", "D10");
  saveSelection(event, selection);
  gone = [selection.seat_ids[1]];
}
/** What asking for the seats leads to: `?reserve=401`, `409` or `offline`. */
function reserve(body: unknown) {
  switch (new URLSearchParams(window.location.search).get("reserve")) {
    case "401":
      return json({ error: "Please sign in to continue." }, 401);
    case "409": {
      const { seat_ids } = JSON.parse(String(body));
      gone = seat_ids.slice(0, 1);
      return json({ error: "Inventory changed. Try again." }, 409);
    }
    case "offline":
      return Promise.reject(new TypeError("Failed to fetch"));
    default:
      return refuse();
  }
}
/** Moves the checkout screens on to the state that a button leads to. */
function checkout(step: string, body: unknown) {
  const sent = JSON.parse(String(body));
  const next: LabCheckout | null =
    step === "release"
      ? "released"
      : step === "payment-attempts"
        ? "paying"
        : step.endsWith("/pay")
          ? paymentMethod(sent.method)!.refusal
            ? "failed"
            : "confirmed"
          : null;
  if (!next)
    return json(
      { error: "This promo code cannot be used for this order." },
      409,
    );
  window.dispatchEvent(
    new CustomEvent("lab:checkout", {
      detail: { state: next, method: sent?.method },
    }),
  );
  // Like the real answer, which leads back to the same page after a payment.
  return json({
    redirect: next === "confirmed" ? window.location.pathname : undefined,
  });
}
const refuse = () =>
  json({ error: "This is the design lab. Nothing was sent or saved." }, 501);

/** Answers the site's own API from fixtures, or refuses. Nothing in the lab may
    reach a controller, and so the database. */
function answer(url: URL, init?: RequestInit) {
  const session = url.pathname.match(
    /^\/api\/sessions\/([^/]+)\/availability$/,
  );
  if (session) {
    const inventory = labInventory(session[1], gone);
    return inventory
      ? json(inventory)
      : json({ error: "This session is not in the lab." }, 404);
  }
  if (url.pathname === "/api/events") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const events = labEvents().filter((e) => e.title.toLowerCase().includes(q));
    return json({ events, total: events.length, page: 1, pageSize: 12 });
  }
  if (url.pathname === "/api/reservations") return reserve(init?.body);
  const step = url.pathname.match(/^\/api\/reservations\/[^/]+\/(.+)$/);
  if (step && step[1] !== "care") return checkout(step[1], init?.body);
  return work(url.pathname, init) ?? refuse();
}

export function LabFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // Layout effects run before every child's useEffect, so the first request a
  // screen makes is already covered.
  useLayoutEffect(() => {
    prepare();
    // A test can hand a seat to somebody else while the page is open.
    const take = (event: Event) => {
      gone = (event as CustomEvent<string[]>).detail;
    };
    window.addEventListener("lab:take", take);
    const original = window.fetch;
    window.fetch = (input, init) => {
      const url = new URL(
        input instanceof Request ? input.url : input,
        window.location.href,
      );
      return url.origin === window.location.origin &&
        url.pathname.startsWith("/api/")
        ? answer(url, init)
        : original(input, init);
    };
    return () => {
      window.removeEventListener("lab:take", take);
      window.fetch = original;
    };
  }, []);
  return (
    <div
      onClickCapture={(event) => {
        // A drag on the home page stage has already said no to this click.
        if (event.defaultPrevented) return;
        const link = (event.target as Element).closest("a");
        const slug = link?.pathname.match(/^\/events\/(lab-\d+)$/)?.[1];
        const to = slug
          ? `/lab/event?slug=${slug}${link!.hash}`
          : link?.pathname === "/events"
            ? `/lab/explore${link.search}`
            : link?.pathname === "/host/reports"
              ? `/lab/reports${link.search}`
              : link?.pathname === "/admin/reviews"
                ? `/lab/admin-reviews${link.search}`
                : link?.pathname === "/admin/settlements"
                  ? `/lab/settlements${link.search}`
                  : link?.pathname.startsWith("/api/")
                    ? "stay"
                    : link && lead(link.pathname);
        if (!to) return;
        // Side posters on the stage turn the row instead of opening a page.
        if (link!.closest("[data-testid=stage]")) return;
        event.preventDefault();
        event.stopPropagation();
        if (to !== "stay") router.push(to);
      }}
    >
      {children}
    </div>
  );
}
