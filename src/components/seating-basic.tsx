"use client";

import dynamic from "next/dynamic";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { CubeIcon } from "@radix-ui/react-icons";
import { EventWork } from "@/components/event-work";
import { PreviewBoundary } from "@/components/preview-boundary";
import { SeatMap } from "@/components/seat-map";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Quantity } from "@/components/ui/quantity";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { draftSeats, seatingLimits } from "@/lib/event-draft";
import type { EventDetail } from "@/lib/events";
import type { Hall } from "@/lib/hall/engine";
import { roomFor } from "@/lib/hall/layout";
import { hallFirst } from "@/lib/hall/support";
import type { Seat } from "@/lib/reservations";
import { cn } from "@/lib/utils";

const Preview = dynamic(() => import("@/components/seat-preview"), {
  ssr: false,
  loading: () => <Skeleton className="h-80 rounded-xl" />,
});
const plain = new Map<string, string>();

/** The seating editor for a database without
    20261223090000_seating_sections.sql: one section of numbered seats for one
    ticket category. Elsewhere seating-editor.tsx takes its place. */
export type SeatingNow = {
  /** The ticket category that has numbered seats already. */
  category: string;
  /** Known only while the event is live. */
  layout: { rows: number; columns: number } | null;
};

export function BasicSeating({
  event,
  current,
}: {
  event: EventDetail;
  current: SeatingNow | null;
}) {
  const work = use(EventWork)!;
  const [category, setCategory] = useState(
    current?.category ?? event.tickets[0]?.id ?? "",
  );
  const [size, setSize] = useState(current?.layout ?? { rows: 4, columns: 6 });
  /** The size that the 3D room shows. It follows a moment later, because each
      new size builds the room again. */
  const [built, setBuilt] = useState(size);
  const [room, setRoom] = useState(false);
  const [seat, setSeat] = useState<Seat | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = saving || work.refreshing;
  const [message, setMessage] = useState<{ text: string; bad: boolean }>();
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<Hall | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** The button cannot be used while it works, so it loses the focus. */
  const back = useRef(false);
  const { rows, columns } = size;
  const seats = useMemo(
    () => draftSeats(rows, columns, category),
    [rows, columns, category],
  );
  const hall = useMemo(
    () => draftSeats(built.rows, built.columns, category),
    [built, category],
  );
  const ticket = event.tickets.find(({ id }) => id === category);
  const total = rows * columns;
  const over = ticket?.capacity != null && total > ticket.capacity;
  const locked = work.status === "pending_review";
  const kind = roomFor(event.category || "other");

  useEffect(() => {
    const later = setTimeout(() => setBuilt({ rows, columns }), 250);
    return () => clearTimeout(later);
  }, [rows, columns]);
  useEffect(() => {
    if (busy || !back.current) return;
    back.current = false;
    if (document.activeElement === document.body) button.current?.focus();
  }, [busy]);
  // The room loads once the section is in view, on a device that can draw it.
  useEffect(() => {
    const target = box.current;
    if (!target) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        if (hallFirst()) setRoom(true);
      },
      { rootMargin: "200px" },
    );
    seen.observe(target);
    return () => seen.disconnect();
  }, []);

  const change = (next: Partial<typeof size>) => {
    setSize({ ...size, ...next });
    setSeat(null);
    setMessage(undefined);
  };
  async function save() {
    back.current = true;
    setSaving(true);
    setMessage(undefined);
    try {
      const response = await fetch(`/api/host/events/${event.id}/seating`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: work.version,
          category_id: category,
          rows,
          columns,
        }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "The seating could not be saved.");
      setMessage({
        bad: false,
        text:
          work.status === "published"
            ? "Seating saved. The event is a draft again: submit it for review."
            : "Seating saved.",
      });
      work.refresh();
    } catch (error) {
      setMessage({
        bad: true,
        text:
          error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : "Could not reach TixWix. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }
  const last = String.fromCharCode(64 + rows);
  return (
    <section aria-labelledby="seating">
      <h2 id="seating" className="text-2xl">
        Seating
      </h2>
      <p className="subtle mt-1 max-w-prose">
        Numbered seats are optional and belong to one ticket category. Without
        them, tickets are general admission and people sit or stand where they
        like.
      </p>
      {!ticket?.name ? (
        <p className="mt-4 text-sm">
          Name a ticket category above and save the draft first.
        </p>
      ) : (
        <>
          {current && (
            <Notice className="mt-5">
              <p className="font-medium">
                {current.layout
                  ? `${ticket.name} has ${current.layout.rows} rows of ${current.layout.columns} seats.`
                  : `${ticket.name} has numbered seats already.`}
              </p>
              <p>
                {current.layout
                  ? "Saving another size replaces them."
                  : "Their number is shown here only while the event is live. Saving a size below replaces them."}{" "}
                That works until somebody holds or books a seat. From then on
                their ticket names a seat that has to exist, so the layout
                stays.
              </p>
            </Notice>
          )}
          <fieldset
            disabled={busy || locked}
            className="mt-5 flex min-w-0 flex-wrap items-end gap-x-6 gap-y-4"
          >
            <legend className="sr-only">Size of the hall</legend>
            {!current && event.tickets.length > 1 && (
              <div className="grid gap-2">
                <Label htmlFor="seating-category">Seats for</Label>
                <Select
                  id="seating-category"
                  className="w-56 max-w-full"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {event.tickets.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <Label aria-hidden>Rows</Label>
              <Quantity
                label="Rows"
                item="row"
                min={1}
                max={seatingLimits.rows}
                value={rows}
                disabled={busy || locked}
                onChange={(value) => change({ rows: value })}
              />
            </div>
            <div className="grid gap-2">
              <Label aria-hidden>Seats per row</Label>
              <Quantity
                label="Seats per row"
                item="seat"
                min={1}
                max={seatingLimits.columns}
                value={columns}
                disabled={busy || locked}
                onChange={(value) => change({ columns: value })}
              />
            </div>
            <Button
              ref={button}
              type="button"
              variant="outline"
              disabled={busy || locked || over}
              onClick={save}
            >
              {busy
                ? "Saving…"
                : current
                  ? "Replace seating"
                  : "Assign seating"}
            </Button>
          </fieldset>
          <p className="mt-3 text-sm tabular-nums">
            <span className="font-medium">
              {total === 1 ? "1 seat" : `${total} seats`}
            </span>
            , {rows === 1 ? "row A" : `rows A to ${last}`}. The most is{" "}
            {seatingLimits.rows} rows of {seatingLimits.columns}.
          </p>
          {over ? (
            <p className="mt-1 text-sm text-destructive">
              {ticket.name} has a capacity of {ticket.capacity}. Choose a
              smaller hall, or raise the capacity above and save the draft.
            </p>
          ) : (
            ticket.capacity !== null &&
            total < ticket.capacity && (
              <p className="subtle mt-1">
                {ticket.name} has a capacity of {ticket.capacity}, but only the{" "}
                {total} numbered seats can be sold.
              </p>
            )
          )}
          <div aria-live="polite">
            {message && !busy && (
              <p
                className={cn(
                  "mt-3 text-sm font-medium",
                  message.bad && "text-destructive",
                )}
              >
                {message.text}
              </p>
            )}
          </div>
          <div
            ref={box}
            data-category={event.category || "other"}
            className="mt-6 grid items-start gap-6 @3xl:grid-cols-2"
          >
            <SeatMap
              seats={seats}
              room={kind}
              colors={plain}
              chosen={seat ? [seat.id] : []}
              focus={seat?.id ?? null}
              compact
              plan="Choose a seat to look at the front from there."
              onFocus={room ? setSeat : () => {}}
              onPick={(picked) => {
                setSeat(picked);
                engine.current?.show({ kind: "seat", id: picked.id });
              }}
            />
            {room ? (
              <PreviewBoundary>
                <Preview
                  seat={hall.find(({ id }) => id === seat?.id) ?? null}
                  seats={hall}
                  room={kind}
                  onReady={(ready) => {
                    engine.current = ready;
                  }}
                />
              </PreviewBoundary>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                onClick={() => setRoom(true)}
              >
                <CubeIcon aria-hidden />
                Show the 3D room
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
