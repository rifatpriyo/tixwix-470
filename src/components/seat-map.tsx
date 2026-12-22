"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { Cross1Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import type { RoomKind } from "@/lib/hall/layout";
import type { Seat } from "@/lib/reservations";
import { seatAfterKey, seatPlan } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

const fronts: Record<RoomKind, string> = {
  concert: "Stage",
  cinema: "Screen",
  comedy: "Stage",
  sports: "Pitch",
  auditorium: "Stage",
};

/** The flat map: the same seats as the 3D hall, seen from above, as real
    buttons. One Tab stop; the arrow keys move between seats. */
export function SeatMap({
  seats,
  room,
  colors,
  chosen,
  focus,
  busy = false,
  compact = false,
  plan: hintText,
  onFocus,
  onPick,
}: {
  seats: Seat[];
  room: RoomKind;
  /** Seat cloth by category. Shown only when there is more than one. */
  colors: Map<string, string>;
  chosen: string[];
  /** The seat the visitor looked at last. */
  focus: string | null;
  busy?: boolean;
  /** Smaller, for use under the 3D hall. */
  compact?: boolean;
  /** Says what choosing a seat does on a map of a hall that is not on sale yet.
      It then needs no key to what is free. */
  plan?: string;
  onFocus: (seat: Seat) => void;
  onPick: (seat: Seat) => void;
}) {
  const plan = useMemo(() => seatPlan(seats), [seats]);
  const [large, setLarge] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const hint = useId();
  const stop =
    [focus, ...chosen].find((id) => seats.some((seat) => seat.id === id)) ??
    (seats.find((seat) => seat.available) ?? seats[0])?.id;
  const mixed = new Set(seats.map((seat) => seat.category_id)).size > 1;

  // Larger seats do not all fit on a phone, so begin at the middle of the hall.
  useEffect(() => {
    const box = frame.current;
    if (large && box) box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }, [large]);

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
    frame.current?.querySelector<HTMLElement>(`[data-seat="${to}"]`)?.focus();
  }

  return (
    <div className="@container">
      <div
        ref={frame}
        className={cn("seat-frame", large && "overflow-x-auto pb-2")}
        data-size={large ? "large" : compact ? "compact" : undefined}
        style={
          { "--columns": plan.width, "--rise": plan.rise } as CSSProperties
        }
      >
        <div className="seat-plan">
          <p aria-hidden className="seat-front">
            {fronts[room]}
          </p>
          <div
            role="grid"
            aria-label="Seat map"
            aria-describedby={hint}
            className="seat-rows"
            onKeyDown={move}
          >
            {plan.rows.map((row) => (
              <div
                key={row.key}
                role="row"
                className="seat-row"
                // The letters stand beside the raised ends of the row.
                style={{ "--up": row.seats[0].rise } as CSSProperties}
              >
                <span role="rowheader" className="seat-letter">
                  <span className="sr-only">Row </span>
                  {row.label}
                </span>
                {row.seats.map(({ seat, x, rise, turn }) => {
                  const mine = chosen.includes(seat.id);
                  return (
                    <span
                      key={seat.id}
                      role="gridcell"
                      className="seat-cell"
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
                        aria-label={`${seat.label}, ${seat.available ? "available" : "unavailable"}`}
                        aria-disabled={!seat.available || busy}
                        onFocus={() => onFocus(seat)}
                        onClick={() => onPick(seat)}
                      >
                        {/* CSS draws the number: the row letter stands beside
                            the row, and the button is already called "D6". */}
                        <span
                          data-number={
                            seat.available || mine
                              ? seat.seat_number
                              : undefined
                          }
                          className={cn(
                            "seat",
                            mine
                              ? "border-primary bg-primary text-primary-foreground"
                              : seat.available
                                ? "border-input bg-field"
                                : "border-transparent bg-muted text-muted-foreground",
                          )}
                        >
                          {!seat.available && !mine && (
                            <Cross1Icon className="size-[0.7em]" />
                          )}
                          {mixed && seat.available && !mine && (
                            <span
                              className="absolute inset-x-1 bottom-0.5 h-1 rounded-full"
                              style={{
                                background: colors.get(seat.category_id),
                              }}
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
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <ul
          aria-label="Seat map key"
          hidden={!!hintText}
          className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm [&[hidden]]:hidden"
        >
          {[
            ["Free", "border-input bg-field"],
            ["Chosen", "border-primary bg-primary"],
            ["Taken", "border-transparent bg-muted text-muted-foreground"],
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
              </span>
              {name}
            </li>
          ))}
        </ul>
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
      <p
        id={hint}
        className={cn("subtle mt-2", !hintText && "pointer-coarse:sr-only")}
      >
        {hintText ??
          "Use the arrow keys to move between seats. Press Enter to choose one."}
      </p>
    </div>
  );
}
