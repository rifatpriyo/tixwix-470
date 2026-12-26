import { PlusIcon } from "@radix-ui/react-icons";
import { useEffect, useId, useRef, useState } from "react";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import {
  pricedInHall,
  rowField,
  rowLimits,
  sessionRow,
  ticketRow,
  type DraftValues,
} from "@/lib/event-draft";
import { bdt, textLang, type EventDetail } from "@/lib/events";
import { counted } from "@/lib/seat-map";
import { cn } from "@/lib/utils";

type Lists = Required<Pick<DraftValues, "sessions" | "tickets">>;
type Given<List extends keyof Lists> = {
  rows: Lists[List];
  /** The saved event, which knows what cannot change here. */
  event?: EventDetail;
  errors: Record<string, string[] | undefined>;
  /** Rows were added, removed or put back. */
  onRows: (rows: Lists[List]) => void;
};

/** Rows of fields that a host adds and removes. One row looks like plain fields;
    more of them are framed and numbered. The fields keep their own values, as
    everywhere in the editor, so a row's `key` decides which fields are its. */
function Rows<Row extends { key: string }>({
  list,
  rows,
  what,
  title,
  blank,
  limit,
  removable,
  onRows,
  children,
}: {
  list: keyof Lists;
  rows: Row[];
  /** "Showtime" */
  what: string;
  title?: (row: Row) => string | undefined;
  blank: (key: string) => Row;
  limit: number;
  removable: (row: Row) => boolean;
  onRows: (rows: Row[]) => void;
  children: (row: Row, name: (field: string) => string) => React.ReactNode;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState<{ row: Row; at: number } | null>(null);
  /** The row to go on with, once it is there. */
  const next = useRef<number | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    const groups = box.current!.querySelectorAll("fieldset");
    const group = groups[Math.min(next.current, groups.length - 1)];
    next.current = null;
    group
      .querySelector<HTMLElement>("input:not([readonly]):not([disabled])")
      ?.focus();
  }, [rows.length]);
  const change = (to: Row[], at: number) => {
    next.current = at;
    onRows(to);
  };
  return (
    <div ref={box} className="space-y-4 @xl:col-span-2">
      {rows.map((row, n) => (
        <fieldset
          key={row.key}
          className={cn("min-w-0", rows.length > 1 && "rounded-lg border p-4")}
        >
          <legend
            className={
              rows.length > 1 ? "px-1.5 text-sm font-medium" : "sr-only"
            }
          >
            {what} {n + 1}
            {title?.(row)}
          </legend>
          <div className="grid gap-5 @xl:grid-cols-2">
            {children(row, (field) => rowField(list, n, field))}
          </div>
          {rows.length > 1 && removable(row) && (
            <Button
              variant="outline"
              size="sm"
              className="mt-4 min-h-11 sm:min-h-9"
              onClick={(e) => {
                e.preventDefault();
                setGone({ row, at: n });
                change(rows.toSpliced(n, 1), n);
              }}
            >
              Remove {what.toLowerCase()} {n + 1}
            </Button>
          )}
        </fieldset>
      ))}
      <div aria-live="polite" className="text-sm empty:hidden">
        {gone && (
          <>
            {what} {gone.at + 1} is removed.{" "}
            <button
              type="button"
              className="text-link min-h-9"
              onClick={() => {
                setGone(null);
                change(rows.toSpliced(gone.at, 0, gone.row), gone.at);
              }}
            >
              Undo
            </button>
          </>
        )}
      </div>
      {rows.length < limit ? (
        <Button
          variant="outline"
          size="sm"
          className="min-h-11 sm:min-h-9"
          onClick={(e) => {
            e.preventDefault();
            setGone(null);
            change([...rows, blank(`${id}${Date.now()}`)], rows.length);
          }}
        >
          <PlusIcon aria-hidden />
          Add a {what.toLowerCase()}
        </Button>
      ) : (
        <p className="subtle">
          An event has at most {limit} {what.toLowerCase()}s.
        </p>
      )}
    </div>
  );
}

export function ShowtimeRows({
  rows,
  event,
  errors,
  onRows,
}: Given<"sessions">) {
  const canceled = (id: string) =>
    !!event?.sessions.find((session) => session.id === id)?.canceled_at;
  return (
    <Rows
      list="sessions"
      what="Showtime"
      rows={rows}
      onRows={onRows}
      blank={sessionRow}
      limit={rowLimits.sessions}
      removable={({ id }) => !canceled(id)}
      title={({ id }) => (canceled(id) ? ", canceled" : undefined)}
    >
      {(row, name) =>
        (
          [
            ["starts_at", "Starts at (Asia/Dhaka)"],
            ["ends_at", "Ends at (Asia/Dhaka)"],
          ] as const
        ).map(([field, label]) => (
          <Field
            key={field}
            name={name(field)}
            label={label}
            type="datetime-local"
            defaultValue={row[field]}
            readOnly={canceled(row.id)}
            error={errors[name(field)]}
          />
        ))
      }
    </Rows>
  );
}

export function TicketRows({ rows, event, errors, onRows }: Given<"tickets">) {
  const saved = (id: string) => event?.tickets.find((t) => t.id === id);
  return (
    <Rows
      list="tickets"
      what="Ticket type"
      rows={rows}
      onRows={onRows}
      blank={ticketRow}
      limit={rowLimits.tickets}
      removable={({ id }) => saved(id)?.kind !== "numbered"}
    >
      {(row, name) => {
        const ticket = saved(row.id);
        const numbered = ticket?.kind === "numbered";
        const field = (key: keyof typeof row, label: string) => ({
          name: name(key),
          label,
          defaultValue: row[key],
          error: errors[name(key)],
        });
        return (
          <>
            {ticket && pricedInHall(event, row.id) ? (
              <div className="text-sm @xl:col-span-2">
                <p lang={textLang(ticket.name)} className="font-medium">
                  {ticket.name}, {bdt(ticket.price_minor)},{" "}
                  {counted(ticket.capacity ?? 0)}
                </p>
                <p className="subtle mt-0.5">
                  Numbered seats. Change the name, price and seats under
                  Seating, below.
                </p>
              </div>
            ) : (
              <>
                <div className="@xl:col-span-2">
                  <Field
                    {...field("name", "Ticket category")}
                    maxLength={100}
                    hint="What people buy, for example Hall seat, Early bird or General admission."
                  />
                </div>
                <Field
                  {...field("price", "Ticket price (BDT)")}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  max="10000000"
                  hint="Enter 0 for a free ticket."
                />
                <Field
                  key={`capacity-${numbered && ticket.capacity}`}
                  {...field("capacity", "Capacity")}
                  {...(numbered && {
                    readOnly: true,
                    defaultValue: ticket.capacity ?? "",
                  })}
                  type="number"
                  inputMode="numeric"
                  step="1"
                  min="1"
                  max="10000000"
                  hint={
                    numbered
                      ? "The seats for sale in the hall below decide this."
                      : "The most tickets for each showtime."
                  }
                />
              </>
            )}
            <Field
              {...field("sale_starts_at", "Sale starts (Asia/Dhaka)")}
              type="datetime-local"
              hint="Empty means as soon as the event is live."
            />
            <Field
              {...field("sale_ends_at", "Sale ends (Asia/Dhaka)")}
              type="datetime-local"
              hint="Empty means until the showtime starts."
            />
          </>
        );
      }}
    </Rows>
  );
}
