"use client";

import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { Cross1Icon } from "@radix-ui/react-icons";
import { AccessIcon } from "@/components/access-icon";
import { Button } from "@/components/ui/button";
import { textLang } from "@/lib/events";
import type { RoomKind } from "@/lib/hall/kinds";
import type { Seat, Section } from "@/lib/reservations";
import { seatAfterKey, seatName, seatPlan, type MapRow } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

const fronts: Record<RoomKind, string> = {
  concert: "Stage",
  cinema: "Screen",
  comedy: "Stage",
  sports: "Pitch",
  auditorium: "Stage",
};
type Use = (seat: Seat) => void;

/** One row. A large hall has 600 seats, so a row draws again only when
    something in it has changed. */
const SeatRow = memo(function SeatRow({
  row,
  far,
  chosen,
  stop,
  busy,
  mixed,
  open,
  marked,
  colors,
  called,
  onFocus,
  onPick,
}: {
  row: MapRow;
  /** This row starts so far in that its letter should stand beside it too. */
  far: boolean;
  chosen: string[];
  /** The seat of this row that Tab stops at, if it is here. */
  stop: string | null;
  busy: boolean;
  mixed: boolean;
  /** Every seat answers, also one that is not for sale. */
  open: boolean;
  /** Only accessible seats stand out. */
  marked: boolean;
  colors: Map<string, string>;
  called: (seat: Seat) => string;
  onFocus: Use;
  onPick: Use;
}) {
  const [first] = row.seats;
  return (
    <div
      role="row"
      className="seat-row"
      // The letters stand beside the raised ends of the row.
      style={{ "--up": first.rise } as CSSProperties}
    >
      <span role="rowheader" className="seat-letter">
        <span className="sr-only">Row </span>
        {row.label}
      </span>
      {far && (
        <span
          aria-hidden
          className="seat-letter-in"
          style={{ "--x": first.x - 1 } as CSSProperties}
        >
          {row.label}
        </span>
      )}
      {row.seats.map(({ seat, x, rise, turn }) => {
        const mine = chosen.includes(seat.id);
        const access = seat.accessible && !seat.blocked;
        const free = seat.available && !mine;
        const state = seat.available
          ? "available"
          : seat.blocked
            ? "not for sale"
            : "unavailable";
        return (
          <span
            key={seat.id}
            role="gridcell"
            className="seat-cell"
            data-dim={(marked && !access) || undefined}
            style={
              {
                "--x": x,
                "--up": rise,
                "--turn": `${-turn}rad`,
              } as CSSProperties
            }
          >
            <button
              type="button"
              data-seat={seat.id}
              tabIndex={seat.id === stop ? 0 : -1}
              aria-pressed={mine}
              aria-label={`${called(seat)}, ${access ? "accessible, " : ""}${state}`}
              aria-disabled={(!seat.available && !open) || busy}
              onFocus={() => onFocus(seat)}
              onClick={() => onPick(seat)}
            >
              {/* CSS draws the number: the row letter stands beside the row,
                  and the button is already called "D6". */}
              <span
                data-number={
                  (seat.available || mine) && !access
                    ? seat.seat_number
                    : undefined
                }
                className={cn(
                  "seat",
                  mine
                    ? "border-primary bg-primary text-primary-foreground"
                    : seat.available
                      ? "border-input bg-field"
                      : seat.blocked
                        ? "border-dashed border-input"
                        : "border-transparent bg-muted text-muted-foreground",
                )}
              >
                {!seat.available && !mine && !seat.blocked && (
                  <Cross1Icon className="size-[0.7em]" />
                )}
                {(free || mine) && access && (
                  <AccessIcon className="size-[1.5em]" />
                )}
                {mixed && free && (
                  <span
                    className="absolute inset-x-1 bottom-0.5 h-1 rounded-full"
                    style={{ background: colors.get(seat.category_id) }}
                  />
                )}
              </span>
            </button>
          </span>
        );
      })}
      <span aria-hidden className="seat-letter seat-letter-end">
        {row.label}
      </span>
    </div>
  );
});

/** The flat map: the same seats as the 3D hall, seen from above, as real
    buttons. One Tab stop; the arrow keys move between seats. */
export function SeatMap({
  seats,
  sections,
  room,
  colors,
  chosen,
  focus,
  busy = false,
  compact = false,
  plan: hintText,
  marked = false,
  onMarked,
  onFocus,
  onPick,
}: {
  seats: Seat[];
  /** How the sections stand to each other. Not needed for one section. */
  sections?: Section[];
  room: RoomKind;
  /** Seat cloth by category. Shown only when there is more than one. */
  colors: Map<string, string>;
  chosen: string[];
  /** The seat the visitor looked at last. */
  focus: string | null;
  busy?: boolean;
  /** Smaller, for use under the 3D hall. */
  compact?: boolean;
  /** Says what choosing a seat does on a map of a hall that is not on sale here.
      It then needs no key to what is free, and blocked seats answer too. */
  plan?: string;
  /** Whether only accessible seats stand out. */
  marked?: boolean;
  /** Without it there is no such choice. */
  onMarked?: (marked: boolean) => void;
  onFocus: Use;
  onPick: Use;
}) {
  /** In a stadium every stand looks at the pitch from a side of its own. */
  const stadium = room === "sports";
  const plan = useMemo(
    () => seatPlan(seats, sections, stadium),
    [seats, sections, stadium],
  );
  const [large, setLarge] = useState(false);
  /** The map is wider than the page and scrolls sideways. Null until that has
      been measured: the seats wait for it, because placing hundreds of them
      twice takes a slow phone most of a second. */
  const [scrolls, setScrolls] = useState<boolean | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const hint = useId();
  const about = useId();
  const stop =
    [focus, ...chosen].find((id) => seats.some((seat) => seat.id === id)) ??
    (seats.find((seat) => seat.available) ?? seats[0])?.id;
  const mixed = useMemo(
    () => new Set(seats.map((seat) => seat.category_id)).size > 1,
    [seats],
  );
  const parts = plan.bands.flatMap((band) => band.sections);
  const many = parts.length > 1;
  const called = useCallback(
    (seat: Seat) => seatName(seat, sections),
    [sections],
  );
  const access = seats.filter((seat) => seat.accessible && !seat.blocked);
  const freeAccess = access.filter((seat) => seat.available);
  const showing = marked && access.length > 0;
  const edge = Math.min(
    0,
    ...plan.rows.map((row) => row.seats[0].x - row.seats[0].rise / 4),
  );
  const latest = useRef({ onFocus, onPick });
  useEffect(() => {
    latest.current = { onFocus, onPick };
  });
  const focused = useCallback((seat: Seat) => latest.current.onFocus(seat), []);
  const picked = useCallback((seat: Seat) => latest.current.onPick(seat), []);

  useLayoutEffect(() => {
    const box = frame.current!;
    const measure = () => setScrolls(box.scrollWidth > box.clientWidth + 2);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [large, plan.width]);
  // A wide hall does not fit on a phone, so begin at its middle.
  useEffect(() => {
    const box = frame.current!;
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }, [large, plan.width]);

  const button = (id: string) =>
    frame.current?.querySelector<HTMLElement>(`[data-seat="${id}"]`);
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const from = (event.target as Element).closest<HTMLElement>("[data-seat]");
    const to =
      from &&
      seatAfterKey(
        plan,
        from.dataset.seat!,
        event.key,
        event.ctrlKey || event.metaKey,
      );
    if (!to) return;
    event.preventDefault();
    button(to)?.focus();
  }
  /** To the middle of a section: its first free seat may be in a corner. */
  function go(name: string) {
    const own = seats.filter((seat) => seat.section === name);
    const free = own.filter((seat) => seat.available);
    const [row] = free.length ? free : own;
    const line = (free.length ? free : own).filter(
      (seat) => seat.row_index === row.row_index,
    );
    const target = button(line[Math.floor((line.length - 1) / 2)].id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", inline: "center" });
  }

  const front = (
    <p aria-hidden className="seat-front">
      <span>{fronts[room]}</span>
    </p>
  );
  return (
    <div className="@container">
      {/* What a click does is worth knowing before the click. */}
      {hintText && (
        <p id={hint} className="subtle mb-4 max-w-prose">
          {hintText}
        </p>
      )}
      {many && (
        <div
          role="group"
          aria-label="Go to a section"
          className="mb-4 flex flex-wrap gap-2"
        >
          {parts.map(({ name }) => {
            const free = seats.filter(
              (seat) => seat.section === name && seat.available,
            ).length;
            return (
              <Button
                key={name}
                size="sm"
                variant="outline"
                className="min-h-11 gap-1.5 sm:min-h-9"
                onClick={() => go(name)}
              >
                <span lang={textLang(name)}>{name}</span>
                {!hintText && (
                  <span className="font-normal text-muted-foreground tabular-nums">
                    {free} free
                  </span>
                )}
              </Button>
            );
          })}
        </div>
      )}
      <div
        ref={frame}
        className="seat-frame"
        data-size={large ? "large" : compact ? "compact" : undefined}
        data-dense={plan.rows.length > 12 || undefined}
        data-straight={scrolls || undefined}
        style={{ "--columns": plan.width } as CSSProperties}
      >
        <div className="seat-plan">
          {!stadium && front}
          <div
            role="grid"
            aria-label="Seat map"
            aria-describedby={hint}
            onKeyDown={move}
          >
            {/* The width of the plan does not depend on the seats in it. */}
            {(scrolls === null ? [] : plan.bands).map((band, index) => (
              <div
                key={band.key}
                role="rowgroup"
                aria-label={
                  many
                    ? band.sections.map(({ name }) => name).join(", ")
                    : undefined
                }
                className="seat-band"
                data-level={band.level}
                data-stand={stadium || undefined}
                // The balcony has a front of its own.
                data-first={
                  plan.bands[index - 1]?.level !== band.level || undefined
                }
                style={{ "--rise": band.rise } as CSSProperties}
              >
                {stadium && front}
                {many && (
                  <div aria-hidden className="seat-names">
                    {band.sections.map(({ name, x, rise }) => (
                      <span
                        key={name}
                        lang={textLang(name)}
                        style={{ "--x": x, "--up": rise } as CSSProperties}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                )}
                {band.rows.map((row) => (
                  <SeatRow
                    key={row.key}
                    row={row}
                    far={row.seats[0].x - edge > 2}
                    chosen={chosen}
                    stop={
                      row.seats.some(({ seat }) => seat.id === stop)
                        ? stop!
                        : null
                    }
                    busy={busy}
                    mixed={mixed}
                    open={!!hintText}
                    marked={showing}
                    colors={colors}
                    called={called}
                    onFocus={focused}
                    onPick={picked}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <ul
          aria-label="Seat map key"
          className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm empty:hidden"
        >
          {[
            ...(hintText
              ? []
              : [
                  ["Free", "border-input bg-field"],
                  ["Chosen", "border-primary bg-primary"],
                  [
                    "Taken",
                    "border-transparent bg-muted text-muted-foreground",
                  ],
                ]),
            ...(access.length ? [["Accessible", "border-input bg-field"]] : []),
            ...(seats.some((seat) => seat.blocked)
              ? [["Not for sale", "border-dashed border-input"]]
              : []),
          ].map(([name, look]) => (
            <li key={name} className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  "grid size-4 place-items-center rounded-t-[5px] rounded-b-[2px] border text-[0.5rem]",
                  look,
                )}
              >
                {name === "Taken" && <Cross1Icon className="size-2" />}
                {name === "Accessible" && <AccessIcon className="size-3" />}
              </span>
              {name}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {onMarked && access.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant={showing ? "secondary" : "outline"}
              className="min-h-11 sm:min-h-9"
              aria-pressed={showing}
              aria-controls={about}
              onClick={() => onMarked(!marked)}
            >
              <AccessIcon />
              Accessible seats
            </Button>
          )}
          {plan.width > 8 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 @[34rem]:hidden"
              aria-pressed={large}
              onClick={() => setLarge(!large)}
            >
              Larger seats
            </Button>
          )}
        </div>
      </div>
      {onMarked && (
        <div id={about} role="status">
          {showing && (
            <div className="mt-3 rounded-lg border p-4 text-sm">
              <p className="max-w-prose">
                The organizer marked these places as accessible: people reach
                them without steps, and there is room for a wheelchair. For
                other needs, ask the organizer before you book.
              </p>
              {freeAccess.length ? (
                <ul
                  aria-label="Free accessible seats"
                  className="mt-2 flex flex-wrap gap-x-4"
                >
                  {freeAccess.slice(0, 24).map((seat) => (
                    <li key={seat.id}>
                      <button
                        type="button"
                        className="text-link min-h-9 pointer-coarse:min-h-11"
                        onClick={() => {
                          button(seat.id)?.focus({ preventScroll: true });
                          button(seat.id)?.scrollIntoView({
                            block: "center",
                            inline: "center",
                          });
                        }}
                      >
                        {called(seat)}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 font-medium">None of them is free now.</p>
              )}
            </div>
          )}
        </div>
      )}
      {!hintText && (
        <p id={hint} className="subtle mt-2 pointer-coarse:sr-only">
          {`Use the arrow keys to move between seats${many ? ", and Page Up and Page Down between sections" : ""}. Press Enter to choose one.`}
        </p>
      )}
    </div>
  );
}
