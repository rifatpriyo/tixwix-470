"use client";

import { use, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDownIcon, PlusIcon } from "@radix-ui/react-icons";
import { AccessIcon } from "@/components/access-icon";
import { EventWork } from "@/components/event-work";
import { HallPreview } from "@/components/hall-preview";
import { HallSketch } from "@/components/hall-sketch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Quantity } from "@/components/ui/quantity";
import { Select } from "@/components/ui/select";
import { bdt, knowsLists, textLang, type EventDetail } from "@/lib/events";
import { roomFor, roomKinds, type RoomKind } from "@/lib/hall/kinds";
import { clothFor } from "@/lib/hall/palette";
import { readHall, saveHall } from "@/lib/saved-draft";
import {
  capacities,
  evenAisles,
  fromTemplate,
  hallLimits,
  layoutBody,
  marked,
  minor,
  ordered,
  planKey,
  planOf,
  planProblems,
  priceKey,
  readAisles,
  seatCount,
  seatsOf,
  section,
  sizeProblems,
  templates,
  trimmed,
  type HallPlan,
  type PlannedPrice,
  type PlannedSection,
  type SeatingLayout,
} from "@/lib/seating";
import { counted } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

const rooms: Record<RoomKind, string> = {
  concert: "Concert hall",
  cinema: "Cinema",
  comedy: "Comedy club",
  sports: "Stadium",
  auditorium: "Auditorium",
};
const levels = { floor: "Floor", balcony: "Balcony" };
/** What choosing a seat on the map does. */
const modes = {
  look: {
    name: "See the view",
    hint: "Choose a seat to look at the front from there.",
  },
  accessible: {
    name: "Mark accessible",
    hint: "Choose the places that people reach without steps and that have room for a wheelchair. Choose one again to take the mark away.",
  },
  blocked: {
    name: "Block seats",
    hint: "Choose the seats that are never sold, for example around the sound desk. Choose one again to sell it.",
  },
};
const priced = ({ name, price }: PlannedPrice) =>
  `${name.trim() || "No name"}${minor(price) === null ? "" : `, ${bdt(minor(price)!)}`}`;

function Swatch({ color }: { color?: string }) {
  return (
    <span
      aria-hidden
      className="size-3.5 shrink-0 rounded-sm"
      style={{ background: color }}
    />
  );
}

/** The fields of one section. */
function SectionFields({
  plan,
  index,
  stadium,
  disabled,
  onChange,
}: {
  plan: HallPlan;
  index: number;
  /** Its stands are on different sides of a pitch. */
  stadium: boolean;
  disabled: boolean;
  onChange: (next: Partial<PlannedSection>) => void;
}) {
  const id = useId();
  const one = plan.sections[index];
  const before = plan.sections[index - 1];
  /** What is being typed, until it is read. */
  const [aisles, setAisles] = useState<string | null>(null);
  const resize = (columns: number) => {
    const even = evenAisles(one.columns, one.aisles.length);
    onChange({
      columns,
      // Even aisles stay even. Others stay where they are.
      aisles:
        even.join() === one.aisles.join()
          ? evenAisles(columns, one.aisles.length)
          : one.aisles,
    });
  };
  const number = (
    label: string,
    item: string,
    value: number,
    max: number,
    change: (value: number) => void,
    min = 1,
  ) => (
    <div className="grid gap-2">
      <Label aria-hidden>{label}</Label>
      <Quantity
        label={label}
        item={item}
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={change}
      />
    </div>
  );
  return (
    <div className="grid gap-5 @md:grid-cols-2">
      <div className="grid content-start gap-2">
        <Label htmlFor={`${id}-name`}>Section name</Label>
        <Input
          id={`${id}-name`}
          value={one.name}
          lang={textLang(one.name)}
          maxLength={40}
          disabled={disabled}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>
      <div className="grid content-start gap-2">
        <Label htmlFor={`${id}-price`}>Sold as</Label>
        <Select
          id={`${id}-price`}
          value={one.price}
          disabled={disabled}
          onChange={(e) => onChange({ price: Number(e.target.value) })}
        >
          {plan.prices.map((price, index) => (
            <option key={index} value={index}>
              {priced(price)}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-5 @md:col-span-2">
        {number("Rows", "row", one.rows, hallLimits.rows, (rows) =>
          onChange({ rows }),
        )}
        {number(
          "Seats per row",
          "seat",
          one.columns,
          hallLimits.columns,
          resize,
        )}
        {number(
          "Aisles",
          "aisle",
          one.aisles.length,
          Math.min(hallLimits.aisles, one.columns - 1),
          (count) => {
            setAisles(null);
            onChange({ aisles: evenAisles(one.columns, count) });
          },
          0,
        )}
        {one.aisles.length > 0 && (
          <div className="grid w-36 gap-2">
            <Label htmlFor={`${id}-aisles`}>Aisles after seats</Label>
            <Input
              id={`${id}-aisles`}
              value={aisles ?? one.aisles.join(", ")}
              disabled={disabled}
              onChange={(e) => {
                setAisles(e.target.value);
                const read = readAisles(e.target.value, one.columns);
                if (read.length) onChange({ aisles: read });
              }}
              onBlur={() => setAisles(null)}
            />
          </div>
        )}
      </div>
      <div className="grid content-start gap-2">
        <Label htmlFor={`${id}-level`}>Level</Label>
        <Select
          id={`${id}-level`}
          value={one.level}
          disabled={disabled}
          onChange={(e) =>
            onChange({ level: e.target.value as PlannedSection["level"] })
          }
        >
          {Object.entries(levels).map(([level, name]) => (
            <option key={level} value={level}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      {before?.level === one.level && (
        <div className="grid content-start gap-2">
          <Label htmlFor={`${id}-place`}>Place</Label>
          <Select
            id={`${id}-place`}
            value={one.beside ? "beside" : "behind"}
            disabled={disabled}
            onChange={(e) => onChange({ beside: e.target.value === "beside" })}
          >
            <option value="behind">
              {stadium
                ? "On another side of the pitch"
                : `Behind ${before.name.trim() || "the section before it"}`}
            </option>
            <option value="beside">
              To the right of {before.name.trim() || "the section before it"}
            </option>
          </Select>
        </div>
      )}
    </div>
  );
}

/** A ticket type without numbered seats, whose name and price are fields of the
    event editor. */
const pricedAbove = (event: EventDetail, id: string | null) =>
  knowsLists(event) &&
  event.tickets.some((t) => t.id === id && t.kind === "general_admission");

export function SeatingEditor({
  event,
  saved,
  owner,
}: {
  event: EventDetail;
  /** The hall as the database has it. */
  saved: SeatingLayout;
  /** Whose unsaved changes these are. */
  owner: string;
}) {
  const work = use(EventWork)!;
  const id = useId();
  /** The saved hall that the plan started from. */
  const [base, setBase] = useState(() => ({
    version: saved.version,
    seated: saved.sections.length > 0,
    plan: planOf(saved),
  }));
  const [draft, setDraft] = useState(base.plan);
  const [restored, setRestored] = useState(false);
  /** The section whose fields are open. */
  const [open, setOpen] = useState<number | null>(
    base.plan.sections.length === 1 ? 0 : null,
  );
  const [mode, setMode] = useState<keyof typeof modes>("look");
  /** Read out from a live region. The page's one status line belongs to the
      event editor, and tests and people look for it there. */
  const [note, setNote] = useState("");
  /** What the last large step replaced. */
  const [undo, setUndo] = useState<{ plan: HallPlan; text: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean }>();
  const button = useRef<HTMLButtonElement>(null);
  /** The button cannot be used while it works, so it loses the focus. */
  const back = useRef(false);
  const list = useRef<HTMLOListElement>(null);

  // The event editor changes the name and amount of the first price, and of
  // every ticket type without numbered seats where it lists them all.
  const [ticket] = event.tickets;
  const plan = useMemo<HallPlan>(
    () => ({
      ...draft,
      prices: draft.prices.map((own, index) => {
        const ticket = event.tickets.find(({ id }) => id === own.id);
        return ticket && (!index || pricedAbove(event, own.id))
          ? {
              ...own,
              name: ticket.name,
              price:
                ticket.price_minor === null
                  ? ""
                  : String(ticket.price_minor / 100),
            }
          : own;
      }),
    }),
    [draft, event],
  );
  const baseKey = planKey(base.plan);
  const dirty = planKey(plan) !== baseKey;
  // The hall was saved elsewhere, or this page came back with what was saved.
  if (saved.version > base.version) {
    const next = planOf(saved);
    setBase({
      version: saved.version,
      seated: saved.sections.length > 0,
      plan: next,
    });
    if (!dirty) setDraft(next);
  }

  const busy = saving || work.refreshing;
  const reviewed = work.status === "pending_review";
  const locked = reviewed || saved.locked;
  const off = busy || locked;
  const total = seatCount(plan);
  const seatsAt = capacities(plan);
  const problems = planProblems(plan);
  const undrawn = sizeProblems(plan).length > 0;
  const accessible = plan.sections.reduce(
    (sum, one) => sum + one.accessible.length,
    0,
  );
  const blocked = total - seatsAt.reduce((sum, seats) => sum + seats, 0);
  const hall = useMemo(
    () =>
      sizeProblems(plan).length ? { seats: [], sections: [] } : seatsOf(plan),
    [plan],
  );
  const prices = useMemo(
    () =>
      plan.prices.map(({ name, price }, index) => ({
        id: priceKey(plan.prices, index),
        name: name.trim() || "No name",
        price_minor: minor(price) ?? 0,
        kind: "numbered" as const,
        remaining: null,
      })),
    [plan.prices],
  );
  const colors = clothFor(prices.map(({ id }) => id));

  const { unsaved } = work;
  useEffect(() => unsaved(dirty), [unsaved, dirty]);
  const first = useRef({ locked, baseKey });
  useEffect(() => {
    const restore = setTimeout(() => {
      const kept = first.current.locked ? null : readHall(owner, event.id);
      if (kept?.base !== first.current.baseKey) return;
      setDraft(kept.plan);
      setRestored(true);
    });
    return () => clearTimeout(restore);
  }, [owner, event.id]);
  const was = useRef(dirty);
  useEffect(() => {
    if (dirty) saveHall(owner, event.id, { base: baseKey, plan });
    else if (was.current) saveHall(owner, event.id, null);
    was.current = dirty;
  }, [dirty, owner, event.id, baseKey, plan]);
  useEffect(() => {
    if (busy || !back.current) return;
    back.current = false;
    if (document.activeElement === document.body) button.current?.focus();
  }, [busy]);

  function change(next: HallPlan) {
    setDraft({ ...next, sections: ordered(next.sections).map(trimmed) });
    setUndo(null);
    setMessage(undefined);
    setNote("");
  }
  /** A step that takes something away, which can be taken back. */
  function replace(next: HallPlan, text: string, opened: number | null) {
    const before = plan;
    change(next);
    setUndo({ plan: before, text });
    setOpen(opened);
  }
  function changeSection(index: number, next: Partial<PlannedSection>) {
    const one = { ...plan.sections[index], ...next };
    const sections = plan.sections.with(index, one);
    change({ ...plan, sections });
    // Another level moves it to another place.
    if (next.level)
      setOpen(
        sections.filter(({ level }, at) =>
          level === one.level ? at < index : level === "floor",
        ).length,
      );
  }
  const changePrice = (index: number, next: Partial<PlannedPrice>) =>
    change({
      ...plan,
      prices: plan.prices.with(index, { ...plan.prices[index], ...next }),
    });
  function addSection() {
    const last = plan.sections.at(-1)!;
    let number = plan.sections.length + 1;
    while (plan.sections.some(({ name }) => name === `Section ${number}`))
      number++;
    change({
      ...plan,
      sections: [
        ...plan.sections,
        section(`Section ${number}`, Math.min(4, last.rows), last.columns, {
          level: last.level,
          price: last.price,
          aisles: last.aisles,
        }),
      ],
    });
    setOpen(plan.sections.length);
    // Its own fields are where the work goes on.
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>("li:last-child input:not([disabled])")
        ?.focus(),
    );
  }

  async function save() {
    back.current = true;
    setSaving(true);
    setMessage(undefined);
    setUndo(null);
    try {
      const response = await fetch(`/api/host/events/${event.id}/seating`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: work.version,
          layout: layoutBody(plan),
        }),
      });
      const result: { error?: string; seating?: SeatingLayout } =
        await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "The seating could not be saved.");
      const next = result.seating ? planOf(result.seating) : plan;
      setBase({
        version: result.seating?.version ?? base.version,
        seated: true,
        plan: next,
      });
      setDraft(next);
      setRestored(false);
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
            : "Could not reach TixWix. Your hall is still here. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  /** How many seats a price has. */
  const sold = (price: number) =>
    plan.sections.some((one) => one.price === price)
      ? `${counted(seatsAt[price])} for sale`
      : saved.categories.some(
            ({ id, kind }) =>
              kind === "numbered" && id === plan.prices[price].id,
          ) ||
          (price && !pricedAbove(event, plan.prices[price].id))
        ? "No section uses it, so it is not kept"
        : "No section uses it";
  const shownRoom = plan.room ?? roomFor(event.category || "other");
  return (
    <section aria-labelledby="seating" className="@container">
      <h2 id="seating" className="text-2xl">
        Seating
      </h2>
      <p className="subtle mt-1 max-w-prose">
        Numbered seats are optional. Without them, tickets are general admission
        and people sit or stand where they like.
      </p>
      {!ticket?.name ? (
        <p className="mt-4 text-sm">
          Name a ticket category above and save the draft first.
        </p>
      ) : (
        <div className="mt-5 space-y-9">
          {saved.locked && (
            <Notice>
              Somebody has held or booked a seat here. Their ticket names a seat
              that has to exist, so this hall stays as it is.
            </Notice>
          )}
          {restored && dirty && (
            <Notice>
              <p>We put back a hall that you had not saved.</p>
              <button
                type="button"
                className="text-link min-h-9"
                onClick={() => {
                  setDraft(base.plan);
                  setRestored(false);
                  setUndo(null);
                }}
              >
                Use the saved hall
              </button>
            </Notice>
          )}
          {!locked && (
            <div role="group" aria-labelledby={`${id}-start`}>
              <h3 id={`${id}-start`} className="text-lg">
                Start from a hall
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-3 @xl:grid-cols-4">
                {templates.map(({ key, name, about, room, sections }) => (
                  <button
                    key={key}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const next = fromTemplate(key, plan.prices)!;
                      replace(next, `${name}, ${seatCount(next)} seats.`, null);
                    }}
                    className="flex flex-col rounded-lg border border-input bg-field p-3 text-left text-sm transition-colors hover:border-foreground/60 disabled:opacity-55"
                  >
                    <HallSketch sections={sections} room={room} />
                    <span className="mt-2 font-medium">{name}</span>
                    <span className="text-muted-foreground">{about}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div aria-live="polite" className="!mt-3 text-sm empty:hidden">
            {undo && (
              <>
                {undo.text}{" "}
                <button
                  type="button"
                  className="text-link min-h-9"
                  onClick={() => {
                    const { plan } = undo;
                    change(plan);
                    setOpen(plan.sections.length === 1 ? 0 : null);
                    setNote("The hall is as it was before.");
                  }}
                >
                  Undo
                </button>
              </>
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <h3 className="text-lg">Sections</h3>
              <p
                className={cn(
                  "text-sm tabular-nums",
                  total > hallLimits.seats && "text-destructive",
                )}
              >
                <span className="font-medium">{counted(total)}</span>. The most
                is {hallLimits.seats}.
              </p>
            </div>
            <ol ref={list} className="mt-3 divide-y rounded-lg border">
              {plan.sections.map((one, index) => {
                const shown = open === index;
                return (
                  <li key={index}>
                    <button
                      type="button"
                      aria-expanded={shown}
                      aria-controls={`${id}-section-${index}`}
                      onClick={() => setOpen(shown ? null : index)}
                      className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm"
                    >
                      <Swatch color={colors.get(prices[one.price]?.id)} />
                      <span className="min-w-0 flex-1">
                        <span
                          lang={textLang(one.name)}
                          className="block font-medium break-words"
                        >
                          {one.name.trim() || "No name"}
                        </span>
                        <span className="block text-muted-foreground tabular-nums">
                          {levels[one.level]},{" "}
                          {one.rows === 1 ? "1 row" : `${one.rows} rows`} of{" "}
                          {one.columns}
                        </span>
                      </span>
                      <ChevronDownIcon
                        aria-hidden
                        className={cn(
                          "shrink-0 text-muted-foreground transition-transform",
                          shown && "rotate-180",
                        )}
                      />
                    </button>
                    <div
                      id={`${id}-section-${index}`}
                      hidden={!shown}
                      className="px-4 pt-2 pb-5"
                    >
                      {shown && (
                        <>
                          <SectionFields
                            plan={plan}
                            index={index}
                            stadium={shownRoom === "sports"}
                            disabled={off}
                            onChange={(next) => changeSection(index, next)}
                          />
                          {plan.sections.length > 1 && !locked && (
                            <div className="mt-5 flex flex-wrap gap-2">
                              {plan.sections[index - 1]?.level ===
                                one.level && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-11 sm:min-h-9"
                                  disabled={busy}
                                  onClick={() => {
                                    const before = plan.sections[index - 1];
                                    change({
                                      ...plan,
                                      sections: plan.sections
                                        .with(index - 1, {
                                          ...one,
                                          beside: before.beside,
                                        })
                                        .with(index, {
                                          ...before,
                                          beside: one.beside,
                                        }),
                                    });
                                    setOpen(index - 1);
                                    setNote(
                                      `${one.name} is before ${before.name} now.`,
                                    );
                                  }}
                                >
                                  Move before {plan.sections[index - 1].name}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-11 sm:min-h-9"
                                disabled={busy}
                                onClick={() => {
                                  replace(
                                    {
                                      ...plan,
                                      sections: plan.sections.toSpliced(
                                        index,
                                        1,
                                      ),
                                    },
                                    `${one.name || "The section"} is removed.`,
                                    plan.sections.length === 2 ? 0 : null,
                                  );
                                  requestAnimationFrame(() =>
                                    list.current
                                      ?.querySelector("button")
                                      ?.focus(),
                                  );
                                }}
                              >
                                Remove section
                              </Button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
            {!locked && plan.sections.length < hallLimits.sections && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3 min-h-11 sm:min-h-9"
                disabled={busy}
                onClick={addSection}
              >
                <PlusIcon aria-hidden />
                Add a section
              </Button>
            )}
          </div>
          <div>
            <h3 className="text-lg">Prices</h3>
            <ul className="mt-3 divide-y rounded-lg border">
              {plan.prices.map((price, index) => (
                <li
                  key={index}
                  className="flex flex-wrap items-end gap-x-4 gap-y-3 px-4 py-3 text-sm"
                >
                  {index === 0 || pricedAbove(event, price.id) ? (
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="flex items-center gap-3 font-medium">
                        <Swatch color={colors.get(prices[index].id)} />
                        <span lang={textLang(price.name)}>{priced(price)}</span>
                      </p>
                      <p className="mt-0.5 pl-6.5 text-muted-foreground tabular-nums">
                        {sold(index)}. Its name and amount are under Tickets,
                        above.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="grid min-w-0 flex-1 basis-44 gap-2">
                        <Label
                          htmlFor={`${id}-price-${index}`}
                          className="flex items-center gap-3"
                        >
                          <Swatch color={colors.get(prices[index].id)} />
                          Name of price {index + 1}
                        </Label>
                        <Input
                          id={`${id}-price-${index}`}
                          value={price.name}
                          lang={textLang(price.name)}
                          maxLength={100}
                          disabled={off}
                          onChange={(e) =>
                            changePrice(index, { name: e.target.value })
                          }
                        />
                      </div>
                      <div className="grid w-28 gap-2">
                        <Label htmlFor={`${id}-amount-${index}`}>
                          Amount {index + 1} (BDT)
                        </Label>
                        <Input
                          id={`${id}-amount-${index}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          value={price.price}
                          disabled={off}
                          onChange={(e) =>
                            changePrice(index, { price: e.target.value })
                          }
                        />
                      </div>
                    </>
                  )}
                  {index > 0 && !pricedAbove(event, price.id) && (
                    <p className="flex min-h-11 items-center text-muted-foreground tabular-nums">
                      {sold(index)}
                    </p>
                  )}
                  {index > 0 && !locked && !pricedAbove(event, price.id) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-11"
                      disabled={busy}
                      aria-label={`Remove ${price.name.trim() || `price ${index + 1}`}`}
                      onClick={() =>
                        replace(
                          {
                            ...plan,
                            prices: plan.prices.toSpliced(index, 1),
                            sections: plan.sections.map((one) => ({
                              ...one,
                              price:
                                one.price === index
                                  ? 0
                                  : one.price - Number(one.price > index),
                            })),
                          },
                          `${price.name.trim() || "The price"} is removed. Its seats are ${plan.prices[0].name} now.`,
                          open,
                        )
                      }
                    >
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {!locked && plan.prices.length < hallLimits.prices && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3 min-h-11 sm:min-h-9"
                disabled={busy}
                onClick={() => {
                  const at = plan.prices.length;
                  change({
                    ...plan,
                    prices: [...plan.prices, { id: null, name: "", price: "" }],
                  });
                  requestAnimationFrame(() =>
                    document.getElementById(`${id}-price-${at}`)?.focus(),
                  );
                }}
              >
                <PlusIcon aria-hidden />
                Add a price
              </Button>
            )}
          </div>
          <div data-category={event.category || "other"}>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <h3 className="text-lg">Look at the hall</h3>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-room`}>Kind of room</Label>
                <Select
                  id={`${id}-room`}
                  className="w-64 max-w-full"
                  value={plan.room ?? ""}
                  disabled={off}
                  onChange={(e) =>
                    change({
                      ...plan,
                      room: (e.target.value || null) as RoomKind | null,
                    })
                  }
                >
                  <option value="">
                    As the event is: {rooms[roomFor(event.category || "other")]}
                  </option>
                  {roomKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {rooms[kind]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            {undrawn ? (
              <p className="rounded-lg border border-dashed border-input p-4 text-sm">
                {problems[0]} Then it can be drawn here.
              </p>
            ) : (
              <HallPreview
                {...hall}
                prices={prices}
                room={shownRoom}
                hint={locked ? undefined : modes[mode].hint}
                tools={
                  !locked && (
                    <div
                      role="group"
                      aria-label="What choosing a seat does"
                      className="flex flex-wrap gap-2"
                    >
                      {Object.entries(modes).map(([key, { name }]) => (
                        <Button
                          key={key}
                          size="sm"
                          variant={mode === key ? "secondary" : "outline"}
                          aria-pressed={mode === key}
                          className="min-h-11 sm:min-h-9"
                          onClick={() => setMode(key as keyof typeof modes)}
                        >
                          {key === "accessible" && <AccessIcon />}
                          {name}
                        </Button>
                      ))}
                    </div>
                  )
                }
                onSeat={
                  mode === "look" || locked
                    ? undefined
                    : (seat) => {
                        if (busy) return;
                        change(marked(plan, seat.id, mode));
                        const on = !seat[mode];
                        setNote(
                          `${seat.section} ${seat.label} is ${
                            mode === "blocked"
                              ? on
                                ? "not for sale"
                                : "for sale again"
                              : on
                                ? "marked as accessible"
                                : "no longer marked as accessible"
                          }.`,
                        );
                      }
                }
              />
            )}
            <p aria-live="polite" className="mt-2 min-h-5 text-sm">
              {note}
            </p>
          </div>
          <div id="save-seating" className="scroll-mb-6 border-t pt-6">
            <p className="text-sm tabular-nums">
              <span className="font-medium">{counted(total)}</span>
              {blocked > 0 && `, ${total - blocked} of them for sale`}
              {accessible > 0 && `, ${accessible} accessible`}.
            </p>
            {problems.length > 0 && !locked && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-destructive">
                {problems.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            )}
            {!locked && (
              <Button
                ref={button}
                type="button"
                variant={dirty ? "default" : "outline"}
                className="mt-4"
                disabled={off || problems.length > 0 || (base.seated && !dirty)}
                onClick={save}
              >
                {busy
                  ? "Saving…"
                  : base.seated
                    ? "Replace seating"
                    : "Assign seating"}
              </Button>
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
          </div>
        </div>
      )}
    </section>
  );
}
