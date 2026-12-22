"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect } from "react";
import { labEvents, labInventory } from "./fixtures";

const json = (data: unknown, status = 200) =>
  Promise.resolve(Response.json(data, { status }));

/** Answers the site's own API from fixtures, or refuses. Nothing in the lab may
    reach a controller, and so the database. */
function answer(url: URL) {
  const session = url.pathname.match(
    /^\/api\/sessions\/([^/]+)\/availability$/,
  );
  if (session) {
    const inventory = labInventory(session[1]);
    return inventory
      ? json(inventory)
      : json({ error: "This session is not in the lab." }, 404);
  }
  if (url.pathname === "/api/events") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const events = labEvents().filter((e) => e.title.toLowerCase().includes(q));
    return json({ events, total: events.length, page: 1, pageSize: 12 });
  }
  return json(
    { error: "This is the design lab. Nothing was sent or saved." },
    501,
  );
}

export function LabFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  // Layout effects run before every child's useEffect, so the first request a
  // screen makes is already covered.
  useLayoutEffect(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      const url = new URL(
        input instanceof Request ? input.url : input,
        window.location.href,
      );
      return url.origin === window.location.origin &&
        url.pathname.startsWith("/api/")
        ? answer(url)
        : original(input, init);
    };
    return () => {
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
            : link?.pathname.startsWith("/api/")
              ? "stay"
              : null;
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
