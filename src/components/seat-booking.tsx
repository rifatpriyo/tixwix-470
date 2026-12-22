"use client";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import dynamic from "next/dynamic";
import { CalendarIcon } from "@radix-ui/react-icons";
import { PreviewBoundary } from "@/components/preview-boundary";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SessionPicker } from "@/components/session-picker";
import { WaitlistJoin } from "@/components/waitlist";
import { bdt, posterUrl, sessionClosed, type EventDetail } from "@/lib/events";
import { roomFor } from "@/lib/hall/layout";
import {
  checkoutSchema,
  type Inventory,
  type Seat,
  type CheckoutInput,
} from "@/lib/reservations";
const Preview = dynamic(() => import("@/components/seat-preview"), {
  ssr: false,
  // As tall as the hall, so the page does not jump when it arrives.
  loading: () => (
    <p className="grid h-[clamp(300px,min(62vh,105vw),600px)] place-items-center rounded-xl border">
      Loading 3D preview…
    </p>
  ),
});
function readRetry(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
export function SeatBooking({
  event,
  now,
}: {
  event: EventDetail;
  /** The server's clock, so both sides draw the same sessions as open. */
  now: number;
}) {
  const sessions = [...event.sessions].sort(
    (a, b) =>
      Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? "") ||
      Number(!a.starts_at) - Number(!b.starts_at) ||
      a.id.localeCompare(b.id),
  );
  const [session, setSession] = useState(
    () =>
      (
        sessions.find((candidate) => !sessionClosed(candidate, now)) ??
        sessions.find((candidate) => !candidate.canceled_at) ??
        sessions[0]
      )?.id ?? "",
  );
  const [inventory, setInventory] = useState<Inventory | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [quantities, setQuantities] = useState<Record<string, number>>({}),
    [focused, setFocused] = useState<Seat | null>(null),
    [preview, setPreview] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [login, setLogin] = useState(false);
  useEffect(() => {
    const restore = setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(`checkout:${event.id}`);
        if (saved) {
          const input = checkoutSchema.parse(JSON.parse(saved));
          if (event.sessions.some((s) => s.id === input.session_id)) {
            setSession(input.session_id);
            setSelected(input.seat_ids);
            setQuantities(
              Object.fromEntries(
                input.general_admission.map((i) => [i.category_id, i.quantity]),
              ),
            );
          }
        }
      } catch {
        /* Storage may be unavailable; API idempotency still applies. */
      }
    }, 0);
    return () => clearTimeout(restore);
  }, [event.id, event.sessions]);
  const hall = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!preview) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    hall.current?.scrollIntoView({
      block: "nearest",
      behavior: calm ? "auto" : "smooth",
    });
  }, [preview]);
  const request = useRef<CheckoutInput | null>(null);
  const router = useRouter();
  const refresh = useCallback(async () => {
    if (!session) return;
    try {
      const response = await fetch(`/api/sessions/${session}/availability`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setInventory(result);
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Could not refresh availability.",
      );
      setInventory(null);
    }
  }, [session]);
  useEffect(() => {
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
  }, [refresh]);
  function reset() {
    request.current = null;
    setMessage("");
  }
  /** The seat map and the 3D hall pick seats the same way. Answers whether
      that changed the choice. */
  function pick(seat: Seat) {
    setFocused(seat);
    if (!seat.available || busy) return false;
    reset();
    setSelected((prev) =>
      prev.includes(seat.id)
        ? prev.filter((id) => id !== seat.id)
        : [...prev, seat.id],
    );
    return true;
  }
  async function checkout() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!request.current) {
        const input = {
          session_id: session,
          idempotency_key: crypto.randomUUID(),
          seat_ids: selected,
          general_admission: Object.entries(quantities)
            .filter(([, n]) => n > 0)
            .map(([category_id, quantity]) => ({ category_id, quantity })),
        };
        const key = `checkout:${event.id}`;
        const saved = readRetry(key);
        if (saved) {
          try {
            const previous = checkoutSchema.parse(JSON.parse(saved));
            if (
              JSON.stringify({ ...previous, idempotency_key: "" }) ===
              JSON.stringify({ ...input, idempotency_key: "" })
            )
              input.idempotency_key = previous.idempotency_key;
          } catch {
            /* Ignore invalid persisted requests. */
          }
        }
        request.current = input;
        try {
          sessionStorage.setItem(key, JSON.stringify(input));
        } catch {
          /* In-memory retries remain available. */
        }
      }
      const response = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.current),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) setLogin(true);
        if (response.status === 409) {
          request.current = null;
          try {
            sessionStorage.removeItem(`checkout:${event.id}`);
          } catch {
            /* Storage may be disabled. */
          }
        }
        throw new Error(result.error ?? "Could not reserve tickets.");
      }
      router.push(`/checkout/${result.reservation.id}`);
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "Connection lost. Retry the same selection to recover your reservation.",
      );
      void refresh();
    } finally {
      setBusy(false);
    }
  }
  const current = inventory?.session_id === session ? inventory : null;
  const picked = sessions.find(
    (candidate) => candidate.id === session && !sessionClosed(candidate, now),
  );
  const chosen = current?.seats.filter((s) => selected.includes(s.id)) ?? [];
  const total =
    chosen.reduce(
      (n, s) =>
        n +
        (current?.categories.find((c) => c.id === s.category_id)?.price_minor ??
          0),
      0,
    ) +
    (current?.categories.reduce(
      (n, c) => n + (quantities[c.id] ?? 0) * c.price_minor,
      0,
    ) ?? 0);
  return (
    <section id="tickets" className="panel" aria-labelledby="tickets-title">
      <h2 id="tickets-title" className="mb-6 text-3xl">
        Choose your tickets
      </h2>
      <SessionPicker
        sessions={sessions}
        value={session}
        disabled={busy}
        now={now}
        onChange={(id) => {
          setSession(id);
          setSelected([]);
          setQuantities({});
          setFocused(null);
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
      {current ? (
        <>
          {current.eligible ? (
            <p className="subtle">
              Availability refreshes every 3 seconds. Your tickets are reserved
              when checkout succeeds.
            </p>
          ) : (
            <p role="status" className="mt-4 font-medium">
              {current.canceled
                ? "This session has been canceled."
                : "This session is no longer accepting reservations."}
            </p>
          )}
          {current.seats.length > 0 ? (
            <>
              <div className="my-5 rounded-md bg-secondary p-3 text-center text-sm font-semibold">
                STAGE
              </div>
              <div className="overflow-x-auto pb-3" aria-label="Seat map">
                {Array.from(new Set(current.seats.map((s) => s.row_label))).map(
                  (row) => (
                    <div key={row} className="mb-2 flex gap-2">
                      <span className="w-6 shrink-0 py-2">{row}</span>
                      {current.seats
                        .filter((s) => s.row_label === row)
                        .map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            aria-pressed={selected.includes(s.id)}
                            aria-label={`${s.label}, ${s.available ? "available" : "unavailable"}`}
                            aria-disabled={!s.available || busy}
                            className={cn(
                              "h-11 min-w-11 rounded-t-lg rounded-b-sm border text-sm font-medium tabular-nums transition-colors",
                              !s.available
                                ? "border-dashed text-muted-foreground line-through"
                                : selected.includes(s.id)
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-input bg-field hover:border-primary",
                            )}
                            onFocus={() => setFocused(s)}
                            onClick={() => pick(s)}
                          >
                            {s.label}
                          </button>
                        ))}
                    </div>
                  ),
                )}
              </div>
              <p className="subtle mb-4">
                Tab between seats; press Enter or Space to select. Unavailable
                seats can still be previewed.
              </p>
              {focused && (
                <p className="my-3">
                  {focused.section} {focused.label} ·{" "}
                  {
                    current.categories.find((c) => c.id === focused.category_id)
                      ?.name
                  }{" "}
                  ·{" "}
                  {bdt(
                    current.categories.find((c) => c.id === focused.category_id)
                      ?.price_minor ?? null,
                  )}{" "}
                  ·{" "}
                  {current.seats.find((s) => s.id === focused.id)?.available
                    ? "Available"
                    : "Unavailable"}
                </p>
              )}
              {current.preview === "concert-hall-v1" ? (
                <>
                  <Button
                    variant="outline"
                    aria-expanded={preview}
                    onClick={() => setPreview((v) => !v)}
                  >
                    {preview ? "Hide 3D preview" : "Explore 3D seat view"}
                  </Button>
                  {preview && (
                    <div ref={hall} className="mt-4 scroll-my-24">
                      <PreviewBoundary>
                        <Preview
                          key={current.session_id}
                          seat={focused}
                          seats={current.seats}
                          room={roomFor(event.category)}
                          categories={current.categories}
                          chosen={chosen
                            .filter((seat) => seat.available)
                            .map((seat) => seat.id)}
                          onPick={pick}
                          poster={event.poster ? posterUrl(event, 960) : null}
                        />
                      </PreviewBoundary>
                    </div>
                  )}
                </>
              ) : (
                <p>
                  No 3D preview is mapped for this venue. Seat selection remains
                  available.
                </p>
              )}
            </>
          ) : (
            <p className="my-4">
              General admission · no numbered seating or mapped 3D preview.
            </p>
          )}
          {current.categories
            .filter((c) => c.kind === "general_admission")
            .map((c) => (
              <label key={c.id} className="my-5 block text-sm font-medium">
                {c.name} · {bdt(c.price_minor)} · {c.remaining} remaining
                <Input
                  aria-label={`${c.name} quantity`}
                  type="number"
                  min={0}
                  max={Math.min(20, c.remaining ?? 0)}
                  value={quantities[c.id] ?? 0}
                  disabled={busy}
                  className="mt-2 w-28"
                  onChange={(e) => {
                    reset();
                    setQuantities((q) => ({
                      ...q,
                      [c.id]: Number(e.target.value),
                    }));
                  }}
                />
              </label>
            ))}
          <p className="my-4">
            Selected:{" "}
            {chosen.map((s) => s.label).join(", ") || "No numbered seats"} ·
            Total {bdt(total)}
          </p>
          <Button
            disabled={
              busy ||
              !current.eligible ||
              (!selected.length &&
                !Object.values(quantities).some((n) => n > 0))
            }
            onClick={checkout}
          >
            {busy ? "Reserving…" : "Continue to checkout"}
          </Button>
          {current.eligible && (
            <WaitlistJoin key={current.session_id} inventory={current} />
          )}
        </>
      ) : (
        <p>Availability is loading or temporarily unavailable.</p>
      )}
      <p role="status" className="mt-4">
        {message}
      </p>
      {login && (
        <Link className="text-link" href="/login">
          Sign in to reserve tickets
        </Link>
      )}
    </section>
  );
}
