"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { CalendarIcon, ChevronUpIcon, CubeIcon } from "@radix-ui/react-icons";
import {
  BestSeatsFinder,
  Chosen,
  finderLimit,
  Prices,
} from "@/components/booking-panel";
import { PreviewBoundary } from "@/components/preview-boundary";
import { SeatMap } from "@/components/seat-map";
import { SeatViewArt } from "@/components/seat-view-art";
import { SessionPicker } from "@/components/session-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WaitlistJoin } from "@/components/waitlist";
import { listed, nearestFree } from "@/lib/best-seats";
import {
  bdt,
  byStart,
  dhakaDay,
  dhakaTime,
  posterUrl,
  saleNote,
  sessionClosed,
  type EventDetail,
} from "@/lib/events";
import type { Hall } from "@/lib/hall/engine";
import { roomFor, roomOf } from "@/lib/hall/kinds";
import { clothFor } from "@/lib/hall/palette";
import { hallFirst } from "@/lib/hall/support";
import {
  keepSeats,
  onSale,
  saleOf,
  ticketLimit,
  type CheckoutInput,
  type Inventory,
  type Seat,
  type Selection,
} from "@/lib/reservations";
import { withReturn } from "@/lib/return-path";
import {
  readRequest,
  readSelection,
  sameSelection,
  saveRequest,
  saveSelection,
} from "@/lib/saved-selection";
import { seatName, seatPlan } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

const Preview = dynamic(() => import("@/components/seat-preview"), {
  ssr: false,
  // As tall as the hall, so the page does not jump when it arrives.
  loading: () => (
    <p className="grid h-[clamp(300px,min(62vh,105vw),600px)] place-items-center rounded-xl border">
      Loading 3D preview…
    </p>
  ),
});

/** The side panel needs this much room; below it there is a bottom sheet. The
    `md:` and `lg:` classes of the grid change at the same widths. */
const widths = {
  panel: "(min-width: 48rem)",
  panelAndWideHall: "(min-width: 64rem)",
};
/** Beside the panel, a tablet would draw more seats across than this too small
    to tap, or make the map scroll. */
const wideHall = 12;
const useWide = (needed: keyof typeof widths) =>
  useSyncExternalStore(
    (changed) => {
      const query = matchMedia(widths[needed]);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(widths[needed]).matches,
    () => true,
  );
const none: Seat[] = [];
const noColors = new Map<string, string>();

/** Chosen places that stopped being free while the visitor was choosing. */
type Lost = {
  seats: Seat[];
  /** Free seats to take instead. */
  swap: Seat[];
  /** "Only 2 Standing floor tickets are left.", or that a sale has ended. */
  fewer: string[];
  /** The visitor may be holding these seats already. */
  maybeMine: boolean;
};

export function SeatBooking({
  event,
  now,
  wanted,
}: {
  event: EventDetail;
  /** The server's clock, so both sides draw the same sessions as open. */
  now: number;
  /** A session id from the address, not yet checked. */
  wanted?: string;
}) {
  const sessions = [...event.sessions].sort(byStart);
  const open = sessions.filter((candidate) => !sessionClosed(candidate, now));
  const [session, setSession] = useState(
    () =>
      (
        open.find(({ id }) => id === wanted) ??
        open[0] ??
        sessions.find((candidate) => !candidate.canceled_at) ??
        sessions[0]
      )?.id ?? "",
  );
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [focused, setFocused] = useState<string | null>(null);
  /** Hall or map. Unset until this device has said what it can draw. */
  const [tab, setTab] = useState<"hall" | "map" | null>(null);
  const [preview, setPreview] = useState(false);
  /** Counts the times the visitor asked to see the hall. */
  const [visits, setVisits] = useState(0);
  /** Only accessible seats stand out on the map and in the search. */
  const [marked, setMarked] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [message, setMessage] = useState("");
  const [stale, setStale] = useState("");
  const [lost, setLost] = useState<Lost | null>(null);
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  /** True once the saved choice, if any, is back. */
  const [restored, setRestored] = useState(false);
  const [leaving, leave] = useTransition();
  const router = useRouter();
  const request = useRef<CheckoutInput | null>(null);
  /** The last request this tab sent, which may have become a reservation. */
  const sent = useRef<CheckoutInput | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const looking = useRef(false);
  const hall = useRef<Hall | null>(null);

  const selection: Selection = {
    session_id: session,
    seat_ids: selected,
    general_admission: Object.entries(quantities)
      .filter(([, n]) => n > 0)
      .map(([category_id, quantity]) => ({ category_id, quantity })),
  };
  const latest = useRef({ selection, quantities, busy });
  useEffect(() => {
    latest.current = { selection, quantities, busy: busy || leaving };
  });

  // The choice survives a reload, signing in and coming back from checkout.
  useEffect(() => {
    const restore = setTimeout(() => {
      setRestored(true);
      sent.current = readRequest(event.id);
      const saved = readSelection(event.id);
      const known =
        saved && event.sessions.find((s) => s.id === saved.session_id);
      if (!known || sessionClosed(known, now)) return;
      // An address that names another session is the newer wish.
      if (
        wanted &&
        wanted !== saved.session_id &&
        event.sessions.some((s) => s.id === wanted)
      )
        return;
      setSession(saved.session_id);
      setSelected(saved.seat_ids);
      setQuantities(
        Object.fromEntries(
          saved.general_admission.map((i) => [i.category_id, i.quantity]),
        ),
      );
    }, 0);
    return () => clearTimeout(restore);
  }, [event.id, event.sessions, now, wanted]);
  useEffect(() => {
    if (!restored) return;
    const { selection } = latest.current;
    const empty =
      !selection.seat_ids.length && !selection.general_admission.length;
    saveSelection(event.id, empty ? null : selection);
  }, [event.id, restored, session, selected, quantities]);

  const enterHall = useCallback(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    stage.current?.focus({ preventScroll: true });
    stage.current?.scrollIntoView({
      block: "nearest",
      behavior: calm ? "auto" : "smooth",
    });
  }, []);
  useEffect(() => {
    if (visits) enterHall();
  }, [visits, enterHall]);

  /** Takes out what is no longer free, and says so. A request that got no clear
      answer may have reserved these very seats, so then nothing changes: trying
      again finds that reservation. */
  const settle = useCallback(
    (next: Inventory) => {
      const { selection, quantities, busy } = latest.current;
      if (
        busy ||
        request.current ||
        next.session_id !== selection.session_id ||
        (sent.current && sameSelection(sent.current, selection))
      )
        return;
      const gone = next.seats.filter(
        (seat) => !seat.available && selection.seat_ids.includes(seat.id),
      );
      const short = next.categories.filter(
        (c) => c.remaining !== null && (quantities[c.id] ?? 0) > c.remaining,
      );
      if (!gone.length && !short.length) return;
      // Nobody took these: their sale ended while the visitor was choosing.
      const closed = next.categories.filter(
        (c) =>
          saleOf(next, c) !== "open" &&
          (short.includes(c) || gone.some((seat) => seat.category_id === c.id)),
      );
      const taken = gone.filter(
        (seat) => !closed.some(({ id }) => id === seat.category_id),
      );
      const keep = selection.seat_ids.filter(
        (id) => !gone.some((seat) => seat.id === id),
      );
      setSelected(keep);
      setQuantities((all) => ({
        ...all,
        ...Object.fromEntries(short.map((c) => [c.id, c.remaining!])),
      }));
      setLost({
        seats: taken,
        swap: next.eligible
          ? nearestFree(
              taken,
              next.seats,
              keep,
              next.sections,
              roomOf(next.preview, event.category) === "sports",
            )
          : none,
        fewer: [
          ...closed.map(
            (c) =>
              `The sale of ${c.name} has ended, so we took it off your list.`,
          ),
          ...short
            .filter((c) => !closed.includes(c))
            .map((c) =>
              c.remaining
                ? `Only ${c.remaining} ${c.name} left, so we changed your number.`
                : `${c.name} is sold out now, so we took it off your list.`,
            ),
        ],
        maybeMine: taken.some((seat) =>
          sent.current?.seat_ids.includes(seat.id),
        ),
      });
      setMessage("");
    },
    [event.category],
  );
  const refresh = useCallback(async () => {
    if (!session) return;
    try {
      const response = await fetch(`/api/sessions/${session}/availability`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setTab((now) => now ?? (hallFirst() ? "hall" : "map"));
      setInventory((before) => keepSeats(before, result));
      setStale("");
      settle(result);
    } catch (e) {
      // The last answer stays on screen: one missed update is no reason to take
      // the map away.
      setStale(
        e instanceof Error && !(e instanceof TypeError) && e.message
          ? e.message
          : "Could not refresh availability.",
      );
    }
  }, [session, settle]);
  useEffect(() => {
    // The saved choice comes first, so that the first answer can check it.
    if (!restored) return;
    let active = true;
    const run = () => {
      if (active) void refresh();
    };
    run();
    const timer = setInterval(run, 3000);
    window.addEventListener("online", run);
    window.addEventListener("focus", run);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
    };
  }, [refresh, restored]);

  const current = inventory?.session_id === session ? inventory : null;
  const seats = current?.seats ?? none;
  const chosen = seats.filter((seat) => selected.includes(seat.id));
  const numbered =
    current?.categories.filter((c) => c.kind === "numbered") ?? [];
  const colors = numbered.length
    ? clothFor(numbered.map(({ id }) => id))
    : noColors;
  const count =
    selected.length + Object.values(quantities).reduce((sum, n) => sum + n, 0);
  const total =
    current?.categories.reduce(
      (sum, c) =>
        sum +
        c.price_minor *
          (c.kind === "numbered"
            ? chosen.filter((seat) => seat.category_id === c.id).length
            : (quantities[c.id] ?? 0)),
      0,
    ) ?? 0;
  const locked = busy || leaving;
  const picked = open.find(({ id }) => id === session);
  const seat = seats.find(({ id }) => id === focused) ?? null;
  const focusedPrice = numbered.find((c) => c.id === seat?.category_id);
  const sections = current?.sections;
  const room = roomOf(current?.preview ?? null, event.category);
  const across = useMemo(
    () => seatPlan(seats, sections, room === "sports").width,
    [seats, sections, room],
  );
  const wide = useWide(across > wideHall ? "panelAndWideHall" : "panel");
  const mapped = !!room && seats.length > 0;
  const called = (seat: Seat) => seatName(seat, sections);
  const names = (list: Seat[]) => listed(list.map(called));
  const nothing =
    !!current?.eligible &&
    seats.every((s) => !s.available) &&
    current.categories.every((c) => c.kind === "numbered" || !c.remaining);
  const sales = current?.categories.map((c) => saleOf(current, c)) ?? [];
  const soldOut = nothing && sales.includes("open") && !sales.includes("soon");
  /** The most tickets that one customer can choose here. */
  const most = Math.min(ticketLimit, event.customer_limit ?? ticketLimit);
  /** Chosen, not free, and kept because this visitor may be the one holding. */
  const held = chosen.filter((s) => !s.available);

  function reset() {
    request.current = null;
    setMessage("");
    setLost(null);
  }
  const roomFull = () =>
    setMessage(
      most < ticketLimit
        ? `One customer can have up to ${most} ${most === 1 ? "ticket" : "tickets"} for this event.`
        : `One booking can have up to ${ticketLimit} tickets.`,
    );
  /** The seat map and the 3D hall pick seats the same way. Answers whether
      that changed the choice. */
  function pick(seat: Seat) {
    setFocused(seat.id);
    if (!seat.available || locked) return false;
    if (!selected.includes(seat.id) && count >= most) {
      roomFull();
      return false;
    }
    reset();
    setSelected((prev) =>
      prev.includes(seat.id)
        ? prev.filter((id) => id !== seat.id)
        : [...prev, seat.id],
    );
    return true;
  }
  function choose(group: Seat[], keep: string[] = []) {
    reset();
    setSelected([...keep, ...group.map(({ id }) => id)]);
    setFocused(group[Math.floor((group.length - 1) / 2)]?.id ?? null);
  }
  function openHall() {
    setTab("hall");
    setPreview(true);
    setVisits((n) => n + 1);
  }
  function look(seat: Seat) {
    setFocused(seat.id);
    looking.current = sheet;
    setSheet(false);
    openHall();
    // A hall that is still loading starts at the focused seat by itself.
    hall.current?.show({ kind: "seat", id: seat.id });
  }
  function setQuantity(category: { id: string }, quantity: number) {
    reset();
    setQuantities((q) => ({ ...q, [category.id]: quantity }));
  }
  async function checkout() {
    if (locked) return;
    setBusy(true);
    setMessage("");
    setLogin(false);
    try {
      if (!request.current) {
        const input = { ...selection, idempotency_key: crypto.randomUUID() };
        // The same choice as before the page was reloaded is the same request.
        const previous = readRequest(event.id);
        if (previous && sameSelection(previous, input))
          input.idempotency_key = previous.idempotency_key;
        request.current = input;
        saveRequest(event.id, input);
      }
      sent.current = request.current;
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.current),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          setLogin(true);
          return;
        }
        if (response.status === 409) {
          request.current = null;
          sent.current = null;
          saveRequest(event.id, null);
        }
        throw new Error(result.error ?? "Could not reserve tickets.");
      }
      leave(() => router.push(`/checkout/${result.reservation.id}`));
    } catch (e) {
      setMessage(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Connection lost. Retry the same selection to recover your reservation.",
      );
      void refresh();
    } finally {
      setBusy(false);
    }
  }

  const back = `/events/${event.slug}?session=${session}#tickets`;
  const notes = (
    <>
      {lost && (
        <Notice tone="warning" role="alert">
          {lost.seats.length > 0 && (
            <p className="font-medium">
              {lost.maybeMine
                ? `${names(lost.seats)} ${lost.seats.length === 1 ? "is" : "are"} already reserved, maybe by you. We took ${lost.seats.length === 1 ? "it" : "them"} off this list.`
                : `Someone else took ${names(lost.seats)}, so we removed ${lost.seats.length === 1 ? "it" : "them"}.`}
            </p>
          )}
          {lost.fewer.map((text) => (
            <p key={text} className="font-medium">
              {text}
            </p>
          ))}
          {lost.swap.length > 0 && (
            <>
              <p>
                {names(lost.swap)}{" "}
                {lost.swap.length === 1
                  ? "is the nearest free seat."
                  : "are the nearest free seats."}
              </p>
              <Button
                size="sm"
                className="mt-2 min-h-11"
                disabled={locked}
                onClick={() => choose(lost.swap, selected)}
              >
                Take {names(lost.swap)} instead
              </Button>
            </>
          )}
        </Notice>
      )}
      {!lost && held.length > 0 && (
        <Notice>
          {names(held)} {held.length === 1 ? "is" : "are"} reserved now. If that
          was you, continue to checkout to return to your reservation.
        </Notice>
      )}
      {login && (
        <Notice role="status">
          <p>Sign in to hold these tickets. Your choice stays as it is.</p>
          <Link
            className={buttonVariants({ size: "sm", className: "mt-2 h-11" })}
            href={withReturn("/login", back)}
          >
            Sign in to reserve tickets
          </Link>
        </Notice>
      )}
      {message && (
        <Notice tone="danger" role="alert">
          {message}
        </Notice>
      )}
    </>
  );
  const buy = (
    <Button
      size="lg"
      className={wide ? "w-full" : "max-sm:px-4"}
      disabled={locked || !current?.eligible || !count}
      onClick={checkout}
    >
      {locked ? "Reserving…" : "Continue to checkout"}
    </Button>
  );
  const when = picked
    ? `${dhakaDay(picked.starts_at)}, ${dhakaTime(picked.starts_at)}`
    : null;
  const tickets = `${count} ${count === 1 ? "ticket" : "tickets"}`;
  const finder = current?.eligible && seats.length > 0 && !nothing && (
    <BestSeatsFinder
      inventory={current}
      disabled={locked}
      max={Math.min(finderLimit, most)}
      accessible={marked}
      stadium={room === "sports"}
      onPrice={(category) => {
        const name = seats.find((s) => s.category_id === category)?.section;
        if (name) hall.current?.show({ kind: "section", name });
      }}
      onFound={choose}
    />
  );
  const basket = current && (count > 0 || finder || !seats.length) && (
    <Chosen
      inventory={current}
      seats={chosen}
      quantities={quantities}
      disabled={locked}
      onView={mapped ? look : undefined}
      onRemove={(seat) => {
        reset();
        setSelected((ids) => ids.filter((id) => id !== seat.id));
      }}
      onQuantity={setQuantity}
    />
  );
  const map = (compact: boolean) => (
    <>
      <SeatMap
        seats={seats}
        sections={sections}
        room={room ?? roomFor(event.category)}
        colors={colors}
        chosen={selected}
        focus={focused}
        busy={locked}
        compact={compact}
        marked={marked}
        onMarked={setMarked}
        onFocus={(seat) => setFocused(seat.id)}
        onPick={pick}
      />
      <p className="mt-3 min-h-6 text-sm font-medium tabular-nums">
        {seat && (
          <>
            {seat.section} {seat.label} · {focusedPrice?.name} ·{" "}
            {bdt(focusedPrice?.price_minor ?? null)} ·{" "}
            {seat.available
              ? "Available"
              : seat.blocked
                ? "Not for sale"
                : focusedPrice && saleOf(current!, focusedPrice) !== "open"
                  ? saleNote(focusedPrice, Date.parse(current!.server_now))
                  : "Unavailable"}
            {seat.accessible && !seat.blocked && " · Accessible"}
          </>
        )}
      </p>
    </>
  );

  return (
    <section
      id="tickets"
      aria-labelledby="tickets-title"
      data-category={event.category}
    >
      <h2 id="tickets-title" className="mb-6 text-3xl sm:text-4xl">
        Choose your tickets
      </h2>
      <SessionPicker
        sessions={sessions}
        value={session}
        disabled={locked}
        now={now}
        onChange={(id) => {
          setSession(id);
          setSelected([]);
          setQuantities({});
          setFocused(null);
          setLogin(false);
          reset();
        }}
      />
      {picked && (
        <a
          href={`/api/events/${event.slug}/calendar?session=${picked.id}`}
          className="text-link mt-1 mb-4 inline-flex min-h-11 items-center gap-2 text-sm"
        >
          <CalendarIcon aria-hidden />
          Add to calendar
        </a>
      )}
      {!current ? (
        <div className="mt-4">
          <p role="status" className="mb-4 text-muted-foreground">
            {stale || "Looking up which tickets are free…"}
          </p>
          <Skeleton className="h-80 rounded-xl" />
        </div>
      ) : (
        <div
          className={cn(
            "mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10",
            across <= wideHall && "md:grid-cols-[minmax(0,1fr)_18rem]",
            across > 26 && "grand-hall",
          )}
        >
          <div className="min-w-0 space-y-6">
            {!current.eligible && (
              <Notice tone="warning" role="status">
                <p className="font-medium">
                  {current.canceled
                    ? "This session has been canceled."
                    : "This session is no longer accepting reservations."}
                </p>
                {open.some(({ id }) => id !== session) && (
                  <p>Choose another session above.</p>
                )}
              </Notice>
            )}
            {soldOut && (
              <Notice tone="warning" role="status">
                <p className="font-medium">This session is sold out.</p>
                {event.visibility !== "private" ? (
                  <p>
                    {open.length > 1
                      ? "Try another session above, or join the waitlist below."
                      : "Join the waitlist below, in case tickets come back."}
                  </p>
                ) : (
                  open.length > 1 && <p>Try another session above.</p>
                )}
              </Notice>
            )}
            {nothing && !soldOut && (
              <Notice tone="warning" role="status">
                <p className="font-medium">
                  {sales.includes("soon")
                    ? "No tickets are free right now."
                    : "The ticket sale has ended."}
                </p>
                {sales.includes("soon") && (
                  <p>The prices say when each ticket type goes on sale.</p>
                )}
              </Notice>
            )}
            {stale && (
              <Notice role="status">
                {stale} What you see may be a little out of date. We keep
                trying.
              </Notice>
            )}
            {!wide && finder}
            {mapped && tab ? (
              <Tabs
                value={tab}
                onValueChange={(next) => {
                  setTab(next as "hall" | "map");
                  if (next === "map") setPreview(false);
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TabsList aria-label="Ways to see the seats">
                    <TabsTrigger value="hall">Hall</TabsTrigger>
                    <TabsTrigger value="map">Map</TabsTrigger>
                  </TabsList>
                  {tab === "map" && (
                    <Button variant="outline" onClick={openHall}>
                      <CubeIcon />
                      Explore 3D seat view
                    </Button>
                  )}
                </div>
                <TabsContent value="hall" tabIndex={-1} className="space-y-6">
                  {preview ? (
                    <div
                      ref={stage}
                      tabIndex={-1}
                      className="scroll-my-24 outline-none"
                    >
                      <PreviewBoundary>
                        <Preview
                          key={current.session_id}
                          seat={seat}
                          seats={seats}
                          sections={sections}
                          room={room}
                          categories={numbered}
                          chosen={chosen
                            .filter((seat) => seat.available)
                            .map((seat) => seat.id)}
                          onPick={pick}
                          onReady={(ready) => {
                            hall.current = ready;
                          }}
                          poster={event.poster ? posterUrl(event, 960) : null}
                          title={event.title}
                        />
                      </PreviewBoundary>
                    </div>
                  ) : (
                    <div
                      data-theme="dark"
                      className="relative isolate flex h-[clamp(13rem,34vh,19rem)] flex-col items-center justify-end gap-3 overflow-hidden rounded-xl bg-background p-5 text-center text-foreground"
                    >
                      <SeatViewArt className="absolute inset-0 -z-10 size-full" />
                      <Button
                        size="lg"
                        className="shadow-overlay"
                        onClick={openHall}
                      >
                        <CubeIcon />
                        Explore 3D seat view
                      </Button>
                    </div>
                  )}
                  <div>{map(true)}</div>
                </TabsContent>
                <TabsContent value="map" tabIndex={-1}>
                  {map(false)}
                </TabsContent>
              </Tabs>
            ) : seats.length > 0 ? (
              <div>
                {map(false)}
                {!mapped && (
                  <p className="subtle">
                    No 3D preview is mapped for this venue. Seat selection
                    remains available.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground">
                General admission. These tickets have no seat numbers.
              </p>
            )}
            {(!wide || !seats.length) && (
              <div>
                {seats.length > 0 && (
                  <h3 className="mb-3 text-lg">Ticket prices</h3>
                )}
                <Prices
                  inventory={current}
                  colors={colors}
                  quantities={quantities}
                  room={Math.max(0, most - count)}
                  disabled={locked || !current.eligible}
                  large={!seats.length}
                  onQuantity={setQuantity}
                />
              </div>
            )}
            {current.eligible &&
              event.visibility !== "private" &&
              onSale(current).length > 0 && (
                <WaitlistJoin
                  key={current.session_id}
                  inventory={current}
                  max={most}
                />
              )}
          </div>
          {wide ? (
            <aside
              aria-label="Your tickets"
              className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col rounded-xl border bg-card"
            >
              {/* Only the middle scrolls, so news and the total stay in sight. */}
              <div className="space-y-3 border-b p-5">
                <h3 className="text-xl">Your tickets</h3>
                {when && <p className="subtle -mt-2">{when}</p>}
                {notes}
              </div>
              <div className="min-h-0 space-y-5 overflow-y-auto p-5 [&>*+*]:border-t [&>*+*]:pt-5">
                {seats.length > 0 && (
                  <Prices
                    inventory={current}
                    colors={colors}
                    quantities={quantities}
                    room={Math.max(0, most - count)}
                    disabled={locked || !current.eligible}
                    onQuantity={setQuantity}
                  />
                )}
                {finder}
                {basket}
              </div>
              <div className="space-y-3 border-t p-5">
                <p
                  role="status"
                  className="flex items-baseline justify-between gap-3 font-semibold tabular-nums"
                >
                  <span>{count ? tickets : "Total"}</span>
                  <span className="font-display text-2xl font-bold">
                    {bdt(total)}
                  </span>
                </p>
                {buy}
                <p className="text-center text-sm text-muted-foreground">
                  Held for 10 minutes while you pay.
                </p>
              </div>
            </aside>
          ) : (
            <div className="bottom-bar sticky bottom-0 z-20 -mx-4 space-y-3 border-t bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-overlay sm:-mx-8 sm:px-8">
              {notes}
              <Sheet open={sheet} onOpenChange={setSheet}>
                <div className="flex items-center justify-between gap-3">
                  <SheetTrigger
                    disabled={!count}
                    className="-ml-2 min-h-12 min-w-0 rounded-md px-2 text-left"
                  >
                    <span
                      role="status"
                      className="block font-display text-xl leading-tight font-bold tabular-nums"
                    >
                      {bdt(total)}
                    </span>
                    <span className="flex items-center gap-1 text-sm text-muted-foreground">
                      {count ? (
                        <>
                          <span className="truncate">{tickets}</span>
                          <ChevronUpIcon aria-hidden className="shrink-0" />
                          <span className="sr-only">Show what you chose</span>
                        </>
                      ) : (
                        "Nothing chosen"
                      )}
                    </span>
                  </SheetTrigger>
                  {buy}
                </div>
                <SheetContent
                  side="bottom"
                  className="overflow-hidden"
                  onCloseAutoFocus={(closing) => {
                    // An open sheet keeps the focus, so "See the view" can only
                    // go to the hall now.
                    if (!looking.current) return;
                    looking.current = false;
                    closing.preventDefault();
                    enterHall();
                  }}
                >
                  <div className="min-h-0 space-y-5 overflow-y-auto p-5">
                    <div>
                      <SheetTitle className="text-2xl">Your tickets</SheetTitle>
                      <SheetDescription className="subtle">
                        {when ?? "No open session"}
                      </SheetDescription>
                    </div>
                    {basket}
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
                    <p className="font-display text-xl font-bold tabular-nums">
                      {bdt(total)}
                    </p>
                    {buy}
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
