"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Cross2Icon,
  EnterFullScreenIcon,
  ExitFullScreenIcon,
  MinusIcon,
  PersonIcon,
  PlusIcon,
  RotateCounterClockwiseIcon,
  SpeakerLoudIcon,
  SpeakerOffIcon,
} from "@radix-ui/react-icons";
import { AccessIcon } from "@/components/access-icon";
import { SeatCard } from "@/components/seat-card";
import { placeCamera, StadiumPlan } from "@/components/stadium-plan";
import { Button } from "@/components/ui/button";
import { bdt, textLang } from "@/lib/events";
import { Hall, type HallView } from "@/lib/hall/engine";
import type { RoomKind } from "@/lib/hall/kinds";
import { layoutHall, seatFacts } from "@/lib/hall/layout";
import { accents, clothFor, ink } from "@/lib/hall/palette";
import type { Inventory, Seat, Section } from "@/lib/reservations";
import { seatName } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

const none: string[] = [];
/** The views from seats that have been drawn, while the page is open. */
const pictures = new Map<string, string>();
const fronts: Record<RoomKind, string> = {
  concert: "From the stage",
  cinema: "From the screen",
  comedy: "From the stage",
  sports: "From the pitch",
  auditorium: "From the stage",
};
type Props = {
  /** The seat that has the focus on the seat map. */
  seat: Seat | null;
  seats: Seat[];
  /** How the sections stand to each other. Not needed for one section. */
  sections?: Section[];
  room?: RoomKind;
  categories?: Inventory["categories"];
  /** Ids of the seats chosen so far. */
  chosen?: string[];
  /** Chooses a seat or lets it go. Answers whether that changed anything. */
  onPick?: (seat: Seat) => boolean;
  poster?: string | null;
  /** The event's title, for the boards beside the pitch. */
  title?: string;
  /** Where to start. Without it: the given seat, or the overview. */
  start?: HallView;
  /** For the design lab and measurements. */
  onReady?: (hall: Hall) => void;
};

/** The 3D hall with its controls. The engine in lib/hall draws; this component
    says in words what can be seen. Bundled by scripts/verify-preview.mjs too,
    so it works without the site's style sheet. */
export default function SeatPreview({
  seat,
  seats,
  sections,
  room = "auditorium",
  categories,
  chosen = none,
  onPick,
  poster = null,
  title,
  start,
  onReady,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const hall = useRef<Hall | null>(null);
  const [failed, setFailed] = useState(false);
  /** The layout whose first picture has been drawn. */
  const [drawn, setDrawn] = useState("");
  const [view, setView] = useState<HallView>(
    () =>
      start ?? (seat ? { kind: "seat", id: seat.id } : { kind: "overview" }),
  );
  const [hover, setHover] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [lit, setLit] = useState(true);
  const [pinned, setPinned] = useState<string | null>(null);
  const [still, setStill] = useState(false);
  const stadium = room === "sports";
  const whole = useRef<HTMLDivElement>(null);
  const mark = useRef<SVGGElement>(null);
  const [full, setFull] = useState<{ can: boolean; on: boolean }>({
    can: false,
    on: false,
  });
  const [loud, setLoud] = useState(false);
  /** The seat on the card: the last one that the mouse rested on, that was
      chosen, or that has the focus on the map. */
  const [shown, setShown] = useState<string | null>(null);
  const [picture, setPicture] = useState<string>();

  // Polling delivers new but equal seats every 3 seconds. Only a different
  // layout builds a new hall; availability changes inside the one that is open.
  const plan = useMemo(
    () =>
      JSON.stringify([
        room,
        sections ?? null,
        seats.map((s) => [
          s.id,
          s.section,
          s.row_index,
          s.seat_number,
          s.columns,
          s.category_id,
        ]),
      ]),
    [room, sections, seats],
  );
  const layout = useMemo(
    () => layoutHall(seats, room, sections),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `plan` holds every part of `seats` that matters here.
    [plan],
  );
  const colors = useMemo(
    () =>
      clothFor(
        categories?.map(({ id }) => id) ?? [
          ...new Set(seats.map((s) => s.category_id)),
        ],
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above.
    [plan],
  );
  const focus = seat?.id ?? null;
  const before = useRef(focus);
  const [followed, setFollowed] = useState(focus);
  if (focus !== followed) {
    setFollowed(focus);
    if (focus) setShown(focus);
  }
  const latest = useRef({ seats, sections, chosen, onPick, onReady, view });
  useEffect(() => {
    latest.current = { seats, sections, chosen, onPick, onReady, view };
  });

  useEffect(() => {
    if (!host.current) return;
    const { seats, sections, chosen, view, onReady } = latest.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saving =
      (navigator as { connection?: { saveData?: boolean } }).connection
        ?.saveData ?? false;
    // A host may draw a smaller hall while looking from a seat it loses.
    const lost =
      (view.kind === "seat" && !seats.some((seat) => seat.id === view.id)) ||
      (view.kind === "section" &&
        !seats.some((seat) => seat.section === view.name));
    let made: Hall;
    try {
      made = new Hall(host.current, {
        room,
        seats,
        sections,
        colors,
        chosen: new Set(chosen),
        accent: accents[room],
        ink,
        poster,
        title,
        view: view.kind === "tour" || lost ? { kind: "overview" } : view,
        still: calm,
        light: saving,
        onHover: setHover,
        onCamera: (camera) => placeCamera(mark.current, layout, camera),
        onPick: (id) => {
          const { seats, onPick } = latest.current;
          const picked = seats.find((s) => s.id === id);
          if (!picked || !onPick) return false;
          // Choosing a seat from another seat should not carry you there.
          before.current = id;
          setShown(id);
          return onPick(picked);
        },
        onSit: (id) => made.show({ kind: "seat", id }),
        onView: setView,
        onDrawn: () => setDrawn(plan),
        onLost: () => {
          setFailed(true);
          made.dispose();
        },
      });
    } catch {
      const failure = setTimeout(() => setFailed(true), 0);
      return () => clearTimeout(failure);
    }
    hall.current = made;
    const calmed = setTimeout(() => {
      setStill(calm);
      setLoud(false);
      if (lost) setView({ kind: "overview" });
    }, 0);
    onReady?.(made);
    return () => {
      clearTimeout(calmed);
      hall.current = null;
      made.dispose();
    };
  }, [plan, room, colors, poster, title, layout]);

  const picked = chosen.join();
  useEffect(() => {
    hall.current?.update(seats, new Set(picked ? picked.split(",") : none));
  }, [seats, picked, plan]);

  // The seat map leads: from a seat, the view follows its focus. Elsewhere the
  // seat is only pointed out, because the visitor chose to look at the room.
  useEffect(() => {
    if (focus === before.current) return;
    before.current = focus;
    if (focus === null) return;
    const sits = latest.current.view.kind === "seat";
    hall.current?.point(sits ? null : focus);
    if (sits) hall.current?.show({ kind: "seat", id: focus });
  }, [focus]);

  // On the way to the card the mouse passes over other seats.
  const hovered = hover?.id;
  useEffect(() => {
    if (!hovered) return;
    const rest = setTimeout(() => setShown(hovered), 180);
    return () => clearTimeout(rest);
  }, [hovered]);
  useEffect(() => {
    const change = () =>
      setFull({
        can: !!document.fullscreenEnabled,
        on: !!whole.current && document.fullscreenElement === whole.current,
      });
    change();
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);

  const byId = (id: string | null) => {
    const index = seats.findIndex((s) => s.id === id);
    return index < 0
      ? null
      : { seat: seats[index], facts: seatFacts(layout.spots[index], room) };
  };
  const price = (s: Seat) =>
    categories?.find(({ id }) => id === s.category_id) ?? null;
  // Without WebGL there is no view to change, so the map's seat is the subject.
  const sitting = byId(failed ? focus : view.kind === "seat" ? view.id : null);
  const mine = focus ?? chosen.at(-1) ?? null;
  const other = byId(pinned);
  const over = hover && byId(hover.id);
  // In the seat itself the picture is all around.
  const card =
    stadium && !failed && !pinned && shown !== sitting?.seat.id
      ? byId(shown)
      : null;
  const carded = card?.seat.id;
  useEffect(() => {
    if (!carded) return;
    const key = `${carded} ${plan}`;
    const known = pictures.get(key);
    const asked = known
      ? setTimeout(() => setPicture(known), 0)
      : setTimeout(() => {
          setPicture(undefined);
          hall.current?.picture(carded, (drawn) => {
            pictures.set(key, drawn);
            setPicture(drawn);
          });
        }, 0);
    return () => clearTimeout(asked);
  }, [carded, plan]);
  const state = (s: Seat) =>
    chosen.includes(s.id)
      ? "Chosen"
      : s.available
        ? "Available"
        : s.blocked
          ? "Not for sale"
          : "Taken";
  const called = (s: Seat) => seatName(s, sections);
  /** The sections with the colour and price of their seats. */
  const parts = (sections?.length ?? 0) > 1 ? sections! : [];
  /** In a stadium one section also has a place to go to. */
  const stands = parts.length
    ? parts
    : stadium && seats.length
      ? [{ name: seats[0].section }]
      : [];
  const priced = (name: string) => {
    const one = seats.find((s) => s.section === name);
    return one && { color: colors.get(one.category_id), price: price(one) };
  };

  function show(next: HallView) {
    setHover(null);
    if (failed) setView(next);
    hall.current?.show(next);
  }
  function pin(id: string | null) {
    setPinned(id);
    hall.current?.pin(id);
  }
  const label =
    view.kind === "seat"
      ? `Approximate stage view from ${sitting ? called(sitting.seat) : "a seat"}`
      : view.kind === "section"
        ? `3D view of ${view.name}`
        : {
            overview: `3D overview of the ${stadium ? "stadium" : "hall"}`,
            stage: `3D view of the seats, ${fronts[room].toLowerCase()}`,
            top: `3D view of the ${stadium ? "stadium" : "hall"} from above`,
            tour: `3D tour of the ${stadium ? "stadium" : "hall"}`,
          }[view.kind];

  useEffect(() => {
    hall.current?.canvas.setAttribute("aria-label", label);
  }, [label, plan, failed]);

  const presets: [HallView | null, string][] = [
    [{ kind: "overview" }, "Overview"],
    [{ kind: "stage" }, fronts[room]],
    [{ kind: "top" }, "Top view"],
    [mine ? { kind: "seat", id: mine } : null, "My seat"],
  ];
  const chips = [...colors].flatMap(([id, color]) => {
    const category = categories?.find((c) => c.id === id);
    return category ? [{ ...category, color }] : [];
  });
  const compared =
    other && sitting && other.seat.id !== sitting.seat.id
      ? { a: other, b: sitting }
      : null;

  return (
    <div
      ref={whole}
      className={
        full.on
          ? "flex flex-col overflow-auto bg-background p-3 text-foreground"
          : undefined
      }
    >
      {failed ? (
        <p role="status">
          3D is unavailable on this device. You can still choose seats using the
          map.
        </p>
      ) : (
        // A hall is dark whatever the theme, and so are the controls on it.
        <div
          data-theme="dark"
          className={cn(
            "overflow-hidden rounded-xl border bg-background text-foreground",
            full.on && "flex min-h-96 flex-1 flex-col",
          )}
        >
          <div className="flex flex-wrap items-center gap-1 border-b bg-card p-2">
            <div
              role="group"
              aria-label="Camera"
              className="contents sm:flex sm:gap-1"
            >
              {presets.map(([next, name]) => (
                <Button
                  key={name}
                  size="sm"
                  className="min-h-11 px-2 sm:min-h-9 sm:px-3"
                  variant={next?.kind === view.kind ? "secondary" : "ghost"}
                  aria-pressed={next?.kind === view.kind}
                  disabled={!next}
                  onClick={() => next && show(next)}
                >
                  {name}
                </Button>
              ))}
            </div>
            <div className="contents sm:ml-auto sm:flex sm:gap-1">
              {!still && (
                <Button
                  size="sm"
                  variant={view.kind === "tour" ? "secondary" : "ghost"}
                  className="min-h-11 px-2 sm:min-h-9 sm:px-3"
                  onClick={() =>
                    show({ kind: view.kind === "tour" ? "overview" : "tour" })
                  }
                >
                  {view.kind === "tour" ? "Stop the tour" : "Take a tour"}
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11 px-2 sm:min-h-9 sm:px-3"
                aria-pressed={!lit}
                onClick={() => {
                  setLit(!lit);
                  hall.current?.setHouse(!lit);
                }}
              >
                Dim the room
              </Button>
              {stadium && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-h-11 px-2 sm:min-h-9 sm:px-3"
                  onClick={() => {
                    setLoud(!loud);
                    hall.current?.sound(!loud);
                  }}
                >
                  {loud ? <SpeakerOffIcon /> : <SpeakerLoudIcon />}
                  {loud ? "Sound off" : "Sound on"}
                </Button>
              )}
            </div>
            {stands.length > 0 && (
              <div
                role="group"
                aria-label="Sections"
                // One line that scrolls, because a hall can have eight.
                className="-mx-2 -mb-2 flex basis-[calc(100%+1rem)] gap-1 overflow-x-auto border-t p-2"
              >
                {stands.map(({ name }) => {
                  const now = view.kind === "section" && view.name === name;
                  const { color, price } = priced(name) ?? {};
                  return (
                    <Button
                      key={name}
                      size="sm"
                      variant={now ? "secondary" : "ghost"}
                      aria-pressed={now}
                      className="min-h-11 shrink-0 px-2 sm:min-h-9 sm:px-3"
                      onClick={() => show({ kind: "section", name })}
                    >
                      <span
                        aria-hidden
                        className="size-3 rounded-sm"
                        style={{ background: color }}
                      />
                      <span lang={textLang(name)}>{name}</span>
                      {price && (
                        <span className="font-normal text-muted-foreground">
                          {bdt(price.price_minor)}
                        </span>
                      )}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
          <div
            className={cn(
              "@container relative",
              full.on && "flex min-h-0 flex-1 flex-col",
            )}
          >
            <div
              className={cn(full.on && "flex min-h-0 flex-1 flex-col")}
              style={{ position: "relative" }}
            >
              <div
                ref={host}
                className={full.on ? "min-h-0 flex-1" : undefined}
                style={
                  full.on
                    ? undefined
                    : { height: "clamp(300px, min(62vh, 105vw), 600px)" }
                }
                onKeyDown={(event) => {
                  const step = {
                    ArrowLeft: [40, 0],
                    ArrowRight: [-40, 0],
                    ArrowUp: [0, 40],
                    ArrowDown: [0, -40],
                  }[event.key];
                  if (!step) return;
                  event.preventDefault();
                  hall.current?.turn(step[0], step[1]);
                }}
              />
              {drawn !== plan && (
                <p className="absolute inset-0 grid place-items-center">
                  Loading 3D preview…
                </p>
              )}
              {over && hover && !card && (
                <p
                  aria-hidden
                  className="pointer-events-none absolute z-10 w-max max-w-60 -translate-x-1/2 -translate-y-full rounded-md border border-input bg-popover px-3 py-2 text-sm shadow-overlay"
                  style={{
                    left: `clamp(7.5rem, ${hover.x}px, calc(100% - 7.5rem))`,
                    top: Math.max(76, hover.y - 14),
                  }}
                >
                  <strong className="block font-semibold">
                    {parts.length > 0 && `${over.seat.section}, row `}
                    {!parts.length && "Row "}
                    {over.seat.row_label}, seat {over.seat.seat_number}
                  </strong>
                  {price(over.seat) && (
                    <span className="block text-muted-foreground">
                      {price(over.seat)!.name} ·{" "}
                      {bdt(price(over.seat)!.price_minor)}
                    </span>
                  )}
                  <span className="block">{state(over.seat)}</span>
                  {over.seat.accessible && !over.seat.blocked && (
                    <span className="flex items-center gap-1.5">
                      <AccessIcon />
                      Accessible
                    </span>
                  )}
                </p>
              )}
              {other && (
                <span
                  aria-hidden
                  className="absolute top-1/2 h-0.5 w-full bg-foreground @min-[560px]:top-0 @min-[560px]:left-1/2 @min-[560px]:h-full @min-[560px]:w-0.5"
                />
              )}
              {other && (
                <p className="absolute top-3 left-3 rounded-md bg-popover px-3 py-1.5 text-sm font-semibold">
                  {called(other.seat)}
                </p>
              )}
              {other && (
                <p className="absolute top-[calc(50%+0.75rem)] left-3 rounded-md bg-popover px-3 py-1.5 text-sm font-semibold @min-[560px]:top-3 @min-[560px]:left-[calc(50%+0.75rem)]">
                  {compared
                    ? called(compared.b.seat)
                    : "Click a seat twice to compare it"}
                </p>
              )}
              <div className="absolute right-3 bottom-3 flex gap-2">
                {stadium && full.can && (
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={full.on ? "Leave full screen" : "Full screen"}
                    className="bg-popover"
                    onClick={() =>
                      void (
                        full.on
                          ? document.exitFullscreen()
                          : whole.current!.requestFullscreen()
                      ).catch(() => {})
                    }
                  >
                    {full.on ? <ExitFullScreenIcon /> : <EnterFullScreenIcon />}
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Zoom out"
                  className="bg-popover"
                  onClick={() => hall.current?.zoom(1.18)}
                >
                  <MinusIcon />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Zoom in"
                  className="bg-popover"
                  onClick={() => hall.current?.zoom(0.85)}
                >
                  <PlusIcon />
                </Button>
              </div>
              {stadium && !other && (
                <StadiumPlan
                  layout={layout}
                  camera={mark}
                  colorOf={(name) => priced(name)?.color}
                  chosen={layout.spots.filter((_, i) =>
                    chosen.includes(seats[i].id),
                  )}
                  current={view.kind === "section" ? view.name : undefined}
                  onStand={(name) => show({ kind: "section", name })}
                  className="absolute bottom-3 left-3 w-28 rounded-lg border border-input bg-popover/85 p-1 @min-[640px]:w-44"
                />
              )}
            </div>
            {card && (
              <SeatCard
                seat={card.seat}
                called={called(card.seat)}
                color={colors.get(card.seat.category_id)}
                price={price(card.seat)}
                state={state(card.seat)}
                about={card.facts.text}
                picture={picture}
                chosen={chosen.includes(card.seat.id)}
                onPick={
                  onPick &&
                  (card.seat.available || chosen.includes(card.seat.id))
                    ? () => {
                        before.current = card.seat.id;
                        onPick(card.seat);
                      }
                    : undefined
                }
                onSit={() => show({ kind: "seat", id: card.seat.id })}
              />
            )}
          </div>
        </div>
      )}
      {sitting ? (
        <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="max-w-prose space-y-1 text-sm">
            <p>
              Approximate audience view from {sitting.seat.section}{" "}
              {sitting.seat.label}. This model illustrates the demo hall;
              sightlines may vary.
            </p>
            <p className="text-muted-foreground">
              {sitting.facts.text}
              {price(sitting.seat) &&
                ` ${price(sitting.seat)!.name}, ${bdt(price(sitting.seat)!.price_minor)}.`}{" "}
              {state(sitting.seat)}.
              {sitting.seat.accessible &&
                !sitting.seat.blocked &&
                " The organizer marked this place as accessible: no steps, and room for a wheelchair."}
            </p>
            {compared && (
              <p role="status" className="font-medium">
                {comparison(compared.a, compared.b, price, called)}
              </p>
            )}
          </div>
          {!failed && (
            <div className="flex flex-wrap gap-2">
              {onPick &&
                (sitting.seat.available ||
                  chosen.includes(sitting.seat.id)) && (
                  <Button
                    size="sm"
                    className="min-h-11"
                    onClick={() => onPick(sitting.seat)}
                  >
                    {chosen.includes(sitting.seat.id) ? "Remove" : "Choose"}{" "}
                    {called(sitting.seat)}
                  </Button>
                )}
              {pinned ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => pin(null)}
                >
                  <Cross2Icon />
                  Stop comparing
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => pin(sitting.seat.id)}
                >
                  Compare with another seat
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  setHover(null);
                  hall.current?.back();
                }}
              >
                <RotateCounterClockwiseIcon />
                Back to the hall
              </Button>
            </div>
          )}
        </div>
      ) : (
        !failed && (
          <p className="mt-4 text-sm text-muted-foreground">
            Drag, or use the arrow keys, to look around.{" "}
            {stadium && "Click a coloured stand to go there. "}
            {onPick
              ? "Click a seat to choose it, or click it twice to see its view."
              : "Click a seat twice to see its view."}
            {pinned && (
              <>
                {" "}
                <button
                  type="button"
                  className="text-link"
                  onClick={() => pin(null)}
                >
                  Stop comparing
                </button>
              </>
            )}
          </p>
        )
      )}
      {!failed && (
        <ul
          aria-label="Seat colours"
          className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm"
        >
          {chips.map(({ id, name, price_minor, color }) => (
            <li key={id} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-3.5 rounded-sm"
                style={{ background: color }}
              />
              {name}, {bdt(price_minor)}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3.5 rounded-sm bg-primary" />
            Chosen
          </li>
          <li className="flex items-center gap-2">
            {stadium ? (
              <PersonIcon aria-hidden className="size-3.5" />
            ) : (
              <span
                aria-hidden
                className="size-3.5 rounded-sm border border-dashed border-input"
              />
            )}
            {stadium ? "Taken, somebody sits there" : "Taken, folded up"}
          </li>
          {stadium && (
            <li className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-3.5 rounded-sm bg-muted-foreground/60"
              />
              Other stands: not sold here
            </li>
          )}
          {seats.some((s) => s.accessible && !s.blocked) && (
            <li className="flex items-center gap-2">
              <AccessIcon />
              Accessible
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

type Compared = { seat: Seat; facts: ReturnType<typeof seatFacts> };
/** "B4 costs BDT 600 less than A1 and is about 2 m closer." */
function comparison(
  a: Compared,
  b: Compared,
  price: (seat: Seat) => { price_minor: number } | null,
  called: (seat: Seat) => string,
) {
  const [costA, costB] = [price(a.seat), price(b.seat)];
  const gap = costA && costB ? costB.price_minor - costA.price_minor : null;
  const cost =
    gap === null
      ? ""
      : gap
        ? `costs ${bdt(Math.abs(gap))} ${gap < 0 ? "less" : "more"} than ${called(a.seat)} and `
        : `costs the same as ${called(a.seat)} and `;
  const metres = Math.round(Math.abs(b.facts.distance - a.facts.distance));
  return `${called(b.seat)} ${cost}is ${
    metres
      ? `about ${metres} m ${b.facts.distance < a.facts.distance ? "closer" : "further away"}`
      : "about as far away"
  }.`;
}
