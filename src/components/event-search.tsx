"use client";
/* eslint-disable @next/next/no-img-element -- The poster endpoint checks access and resizes. */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Cross2Icon, MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { dhakaDate, posterUrl, textLang, type EventDetail } from "@/lib/events";
import { cn } from "@/lib/utils";

type Results =
  | { state: "idle" | "loading" | "failed" }
  | { state: "ready"; events: EventDetail[]; total: number };
const idle: Results = { state: "idle" };
const visible = 6;

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export function EventSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      const combination =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "k";
      const slash =
        event.key === "/" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !typing(event.target);
      if (!combination && !slash) return;
      // Never open on top of another dialog.
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-keyshortcuts="Control+K /"
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "w-11 px-0 text-muted-foreground has-[>svg]:px-0 md:w-36 md:justify-start lg:w-52 md:border md:border-input md:bg-field md:font-normal md:has-[>svg]:px-3",
        )}
      >
        <MagnifyingGlassIcon aria-hidden className="size-5 md:size-4" />
        <span className="sr-only md:not-sr-only">Search</span>
        <kbd
          aria-hidden
          className="ml-auto hidden rounded border px-1.5 font-sans text-xs md:block"
        >
          /
        </kbd>
      </DialogTrigger>
      <DialogContent
        closeButton={false}
        aria-describedby={undefined}
        className="top-4 max-w-xl translate-y-0 gap-0 overflow-hidden p-0 sm:top-[12vh]"
      >
        <DialogTitle className="sr-only">Search events</DialogTitle>
        <SearchPanel close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SearchPanel({ close }: { close: () => void }) {
  const router = useRouter();
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>(idle);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      request.current?.abort();
    },
    [],
  );

  function search(text: string) {
    setQuery(text);
    setActive(-1);
    clearTimeout(timer.current);
    request.current?.abort();
    const q = text.trim();
    if (!q) {
      setResults(idle);
      return;
    }
    setResults({ state: "loading" });
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      request.current = controller;
      try {
        const response = await fetch(
          `/api/events?${new URLSearchParams({ q })}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Search failed");
        const data = await response.json();
        if (controller.signal.aborted) return;
        setResults({ state: "ready", events: data.events, total: data.total });
      } catch {
        if (!controller.signal.aborted) setResults({ state: "failed" });
      }
    }, 220);
  }
  function go(href: string) {
    close();
    router.push(href);
  }
  const q = query.trim();
  const all = q ? `/events?${new URLSearchParams({ q })}` : "/events";
  const events =
    results.state === "ready" ? results.events.slice(0, visible) : [];

  return (
    <>
      <form
        role="search"
        action="/events"
        className="flex items-center gap-2 border-b pr-2 pl-4"
        onSubmit={(event) => {
          event.preventDefault();
          go(active >= 0 ? `/events/${events[active].slug}` : all);
        }}
      >
        <MagnifyingGlassIcon
          aria-hidden
          className="size-5 shrink-0 text-muted-foreground"
        />
        <input
          name="q"
          type="text"
          role="combobox"
          aria-label="Search events by title"
          aria-expanded={events.length > 0}
          aria-controls={`${id}-results`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          placeholder="Search by event title"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={160}
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            // Enter and arrows belong to the keyboard while it composes Bangla.
            if (event.nativeEvent.isComposing || !events.length) return;
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            // -1 is the field itself, so arrows can always return to it.
            setActive(
              ((active + 1 + step + events.length + 1) % (events.length + 1)) -
                1,
            );
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground"
        />
        <DialogClose
          aria-label="Close"
          className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Cross2Icon />
        </DialogClose>
      </form>
      <div className="max-h-[min(26rem,60dvh)] overflow-y-auto p-2">
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          {results.state === "idle" && "Type a title to find an event."}
          {results.state === "loading" && "Searching…"}
          {results.state === "failed" &&
            "Search is unavailable right now. Press Enter to open Explore."}
          {results.state === "ready" &&
            (results.total === 0
              ? `No published events match “${q}”.`
              : results.total > visible
                ? `Showing ${visible} of ${results.total} events. Press Enter for all.`
                : `${results.total} ${results.total === 1 ? "event" : "events"} found.`)}
        </p>
        {results.state === "loading" && (
          <div className="space-y-2 px-3 pb-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        )}
        <ul id={`${id}-results`} role="listbox" aria-label="Matching events">
          {events.map((event, index) => (
            <li
              key={event.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              ref={(node) => {
                if (node && index === active)
                  node.scrollIntoView({ block: "nearest" });
              }}
              onPointerMove={() => setActive(index)}
              onClick={() => go(`/events/${event.slug}`)}
              className="flex cursor-pointer items-center gap-3 rounded-lg p-2 aria-selected:bg-accent"
            >
              <span
                data-category={event.category}
                className="flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-event"
              >
                {event.poster ? (
                  <img
                    src={posterUrl(event, 320)}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  <MagnifyingGlassIcon aria-hidden />
                )}
              </span>
              <span className="min-w-0">
                <span
                  lang={textLang(event.title)}
                  className="block truncate font-medium"
                >
                  {event.title}
                </span>
                <span className="block truncate text-sm text-muted-foreground">
                  {dhakaDate(event.next_session)}
                  {event.venue && ` · ${event.venue.name}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
