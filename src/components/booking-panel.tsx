"use client";

import { useState } from "react";
import {
  ChevronDownIcon,
  Cross2Icon,
  EyeOpenIcon,
} from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Quantity } from "@/components/ui/quantity";
import { Select } from "@/components/ui/select";
import { bestSeats, listed, type BestSeats } from "@/lib/best-seats";
import { bdt, saleNote, textLang } from "@/lib/events";
import {
  onSale,
  saleOf,
  ticketLimit,
  type Inventory,
  type Seat,
} from "@/lib/reservations";
import { seatName } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

type Category = Inventory["categories"][number];

/** How many places are left, from the live count and never a guess. */
export function left(category: Category, seats: Seat[]) {
  const count =
    category.remaining ??
    seats.filter((s) => s.available && s.category_id === category.id).length;
  const what = category.kind === "numbered" ? "seat" : "ticket";
  return {
    count,
    text: count ? `${count} ${what}${count === 1 ? "" : "s"} left` : "Sold out",
  };
}

/** Every price with its real count, and a number to choose where the places
    have no seat numbers. */
export function Prices({
  inventory,
  colors,
  quantities,
  room,
  disabled,
  large = false,
  onQuantity,
}: {
  inventory: Inventory;
  colors: Map<string, string>;
  quantities: Record<string, number>;
  /** How many more tickets fit in this booking. */
  room: number;
  disabled: boolean;
  /** For events without numbered seats, where this is the whole choice. */
  large?: boolean;
  onQuantity: (category: Category, quantity: number) => void;
}) {
  return (
    <ul className={cn(large ? "space-y-4" : "divide-y")}>
      {inventory.categories.map((category) => {
        const { count, text } = left(category, inventory.seats);
        const note = saleNote(category, Date.parse(inventory.server_now));
        const open = saleOf(inventory, category) === "open";
        const quantity = quantities[category.id] ?? 0;
        return (
          <li
            key={category.id}
            className={cn(
              "flex items-center justify-between gap-4",
              large
                ? "rounded-xl border bg-card p-5 has-[input:not([value='0'])]:border-primary"
                : "py-3 first:pt-0 last:pb-0",
            )}
          >
            <div className="min-w-0">
              <p
                lang={textLang(category.name)}
                className={cn(
                  "flex items-center gap-2 font-medium",
                  large && "font-display text-xl font-bold",
                )}
              >
                {category.kind === "numbered" && colors.size > 1 && (
                  <span
                    aria-hidden
                    className="size-3 shrink-0 rounded-sm"
                    style={{ background: colors.get(category.id) }}
                  />
                )}
                {category.name}
              </p>
              <p className="text-sm text-muted-foreground tabular-nums">
                <span className="block">{bdt(category.price_minor)}</span>
                {open && text}
                {note && <span className="block">{note}</span>}
              </p>
            </div>
            {category.kind === "general_admission" && (
              <Quantity
                label={`${category.name} quantity`}
                item={category.name}
                value={quantity}
                max={Math.min(count, quantity + room)}
                disabled={disabled || (!count && !quantity)}
                onChange={(next) => onQuantity(category, next)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Finds a group of seats next to each other. lib/best-seats.ts decides. */
export function BestSeatsFinder({
  inventory,
  disabled,
  max,
  accessible = false,
  stadium = false,
  onPrice,
  onFound,
}: {
  inventory: Inventory;
  disabled: boolean;
  max: number;
  /** The visitor looks for accessible seats. */
  accessible?: boolean;
  /** Its stands are on different sides of a pitch. */
  stadium?: boolean;
  /** A price was chosen, so the hall can show where it is. */
  onPrice?: (category: string) => void;
  onFound: (seats: Seat[]) => void;
}) {
  const [count, setCount] = useState(2);
  const [category, setCategory] = useState("");
  const [budget, setBudget] = useState("");
  const [more, setMore] = useState(false);
  const [result, setResult] = useState<BestSeats | null>(null);
  const numbered = onSale(inventory).filter((c) => c.kind === "numbered");
  function find(size = count) {
    const limit = Number.parseFloat(budget);
    const found = bestSeats(
      inventory.seats,
      numbered,
      {
        count: size,
        category: category || null,
        budget: limit > 0 ? Math.round(limit * 100) : null,
        accessible,
      },
      inventory.sections,
      stadium,
    );
    setCount(size);
    setResult(found);
    if (found.seats) onFound(found.seats);
  }
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        find();
      }}
      aria-labelledby="best-seats"
    >
      <h3 id="best-seats" className="text-lg">
        Best seats together
      </h3>
      <fieldset disabled={disabled} className="mt-3 min-w-0">
        <legend className="sr-only">What to look for</legend>
        <div className="flex flex-wrap items-center gap-3">
          <Quantity
            label="Number of seats"
            item="seat"
            min={1}
            max={max}
            value={Math.min(count, max)}
            onChange={setCount}
          />
          <Button type="submit" variant="outline" className="flex-1">
            Find seats
          </Button>
        </div>
        <details
          className="group mt-1"
          open={more}
          onToggle={(event) => setMore(event.currentTarget.open)}
        >
          <summary className="inline-flex min-h-11 list-none items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ChevronDownIcon
              aria-hidden
              className="transition-transform group-open:rotate-180"
            />
            {numbered.length > 1 ? "Set a price or a budget" : "Set a budget"}
          </summary>
          <div className="flex flex-wrap gap-3 pb-1">
            {numbered.length > 1 && (
              <label className="grid min-w-36 flex-1 gap-1.5 text-sm">
                Price
                <Select
                  value={category}
                  onChange={(event) => {
                    setCategory(event.target.value);
                    if (event.target.value) onPrice?.(event.target.value);
                  }}
                >
                  <option value="">Any price</option>
                  {numbered.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}, {bdt(item.price_minor)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label className="grid min-w-36 flex-1 gap-1.5 text-sm">
              Most to spend on all seats (BDT)
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={budget}
                onChange={(event) => setBudget(event.target.value)}
              />
            </label>
          </div>
        </details>
        {accessible && (
          <p className="text-sm text-muted-foreground">
            With at least one accessible seat.
          </p>
        )}
      </fieldset>
      <div role="status" className="text-sm empty:hidden [&>*]:mt-3">
        {result?.seats && (
          <p>
            {listed(
              result.seats.map((seat) => seatName(seat, inventory.sections)),
            )}{" "}
            {result.seats.length === 1 ? "is" : "are"} the best free{" "}
            {result.seats.length === 1 ? "seat" : "seats together"}. We chose{" "}
            {result.seats.length === 1 ? "it" : "them"} for you.
          </p>
        )}
        {result && !result.seats && <p>{result.reason}</p>}
      </div>
      {result && !result.seats && result.fits > 0 && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-3 min-h-11"
          disabled={disabled}
          onClick={() => find(result.fits)}
        >
          {result.fits === 1
            ? "Find 1 seat"
            : `Find ${result.fits} together instead`}
        </Button>
      )}
    </form>
  );
}

/** What has been chosen so far and what it costs. */
export function Chosen({
  inventory,
  seats,
  quantities,
  disabled,
  onView,
  onRemove,
  onQuantity,
}: {
  inventory: Inventory;
  seats: Seat[];
  quantities: Record<string, number>;
  disabled: boolean;
  onView?: (seat: Seat) => void;
  onRemove: (seat: Seat) => void;
  onQuantity: (category: Category, quantity: number) => void;
}) {
  const lines = inventory.categories.flatMap((category) => {
    const count =
      category.kind === "numbered"
        ? seats.filter((seat) => seat.category_id === category.id).length
        : (quantities[category.id] ?? 0);
    return count ? [{ category, count }] : [];
  });
  if (!lines.length)
    return (
      <p className="text-sm text-muted-foreground">
        {inventory.seats.length
          ? "Nothing chosen yet. Pick seats on the map, or let us find seats together."
          : "Nothing chosen yet. Choose how many tickets you need."}
      </p>
    );
  const chip =
    "flex h-11 w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40";
  return (
    <div className="space-y-4">
      {seats.length > 0 && (
        <ul aria-label="Chosen seats" className="flex flex-wrap gap-2">
          {seats
            .map((seat) => ({ seat, name: seatName(seat, inventory.sections) }))
            .map(({ seat, name }) => (
              <li
                key={seat.id}
                className="flex items-center overflow-hidden rounded-md border border-input bg-field pl-3 font-semibold"
              >
                <span className="pr-1.5">{name}</span>
                {onView && (
                  <button
                    type="button"
                    aria-label={`See the view from ${name}`}
                    onClick={() => onView(seat)}
                    className={chip}
                  >
                    <EyeOpenIcon />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  disabled={disabled}
                  onClick={() => onRemove(seat)}
                  className={chip}
                >
                  <Cross2Icon />
                </button>
              </li>
            ))}
        </ul>
      )}
      <ul className="space-y-1.5 text-sm tabular-nums">
        {lines.map(({ category, count }) => (
          <li key={category.id} className="flex items-center gap-3">
            <span className="min-w-0 flex-1" lang={textLang(category.name)}>
              {count} × {category.name}
            </span>
            {bdt(count * category.price_minor)}
            {category.kind === "general_admission" && (
              <button
                type="button"
                aria-label={`Remove ${category.name}`}
                disabled={disabled}
                onClick={() => onQuantity(category, 0)}
                className={cn(chip, "-my-3 -mr-2 rounded-md")}
              >
                <Cross2Icon />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export const finderLimit = Math.min(10, ticketLimit);
