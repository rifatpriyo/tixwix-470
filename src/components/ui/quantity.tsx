"use client";

import * as React from "react";
import { MinusIcon, PlusIcon } from "@radix-ui/react-icons";
import { cn } from "@/lib/utils";

/** A whole number with a button on each side. Typing works too. */
function Quantity({
  label,
  item,
  value,
  onChange,
  min = 0,
  max,
  disabled,
  className,
}: {
  /** Names the field, for example "Standing floor quantity". */
  label: string;
  /** What one of them is called, for the buttons. */
  item: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max: number;
  disabled?: boolean;
  className?: string;
}) {
  const set = (next: number) =>
    onChange(Math.min(max, Math.max(min, Math.trunc(next) || min)));
  const button =
    "flex size-11 shrink-0 items-center justify-center transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <span
      data-slot="quantity"
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border border-input bg-field",
        disabled && "opacity-55",
        className,
      )}
    >
      <button
        type="button"
        aria-label={`One ${item} fewer`}
        disabled={disabled || value <= min}
        onClick={() => set(value - 1)}
        className={cn(button, "rounded-l-[7px]")}
      >
        <MinusIcon />
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onFocus={(event) => event.target.select()}
        onChange={(event) => set(event.target.valueAsNumber)}
        className="h-11 w-10 [appearance:textfield] border-x outline-offset-0 bg-transparent text-center font-semibold tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`One ${item} more`}
        disabled={disabled || value >= max}
        onClick={() => set(value + 1)}
        className={cn(button, "rounded-r-[7px]")}
      >
        <PlusIcon />
      </button>
    </span>
  );
}

export { Quantity };
