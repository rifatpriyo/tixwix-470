"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Quantity } from "@/components/ui/quantity";
import { Select } from "@/components/ui/select";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { dhakaDate, dhakaDay, dhakaTime, textLang } from "@/lib/events";
import type { WaitlistEntry } from "@/lib/post-purchase";
import { onSale, type Inventory } from "@/lib/reservations";

export function WaitlistJoin({
  inventory,
  max,
}: {
  inventory: Inventory;
  /** The most tickets that one customer can have. */
  max: number;
}) {
  const categories = onSale(inventory);
  const left = (id: string) =>
    inventory.categories.find((item) => item.id === id)?.remaining ??
    inventory.seats.filter((seat) => seat.available && seat.category_id === id)
      .length;
  // Nothing to choose when the only kind of ticket is sold out.
  const [category, setCategory] = useState(() => {
    const [only, ...others] = categories;
    return only && !others.length && !left(only.id) ? only.id : "";
  });
  const [quantity, setQuantity] = useState(1);
  const [joined, setJoined] = useState(false);
  const field = useId();
  const { run, busy, error } = usePostPurchaseAction("/api/waitlist");
  const chosen = categories.find((item) => item.id === category);
  const available = left(category);
  const enough = !!chosen && quantity <= available;
  return (
    <form
      className="mt-8 space-y-4 border-t pt-6"
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          {
            action: "join",
            session_id: inventory.session_id,
            category_id: category,
            quantity,
          },
          () => setJoined(true),
        );
      }}
    >
      <div className="space-y-1">
        <h3 className="text-xl">Waitlist</h3>
        <p className="max-w-prose text-sm">
          Not enough tickets left? Joining is free. When enough tickets come
          back, we hold them for you and tell you under Notifications. You then
          have until the time shown there to accept and pay.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-2">
          <Label htmlFor={`${field}-category`}>Category</Label>
          <Select
            id={`${field}-category`}
            className="w-56 max-w-full"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setJoined(false);
            }}
          >
            <option value="">Choose a category</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-2">
          <Label aria-hidden>Tickets</Label>
          <Quantity
            // Its border adds two pixels, which would lift the label above.
            className="-my-px"
            label="Waitlist quantity"
            item="ticket"
            min={1}
            max={max}
            value={quantity}
            onChange={(value) => {
              setQuantity(value);
              setJoined(false);
            }}
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={busy || joined || !chosen || enough}
        >
          Join waitlist
        </Button>
        <Link
          className="text-link inline-flex min-h-11 items-center text-sm"
          href="/dashboard/waitlist"
        >
          My waitlist
        </Link>
      </div>
      <p role="status" className="text-sm empty:hidden">
        {joined
          ? "You are on the waitlist. Open My waitlist to see your place."
          : enough
            ? `${available === 1 ? "1 ticket is" : `${available} tickets are`} still available, so you can book now.`
            : ""}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

const states: Record<
  WaitlistEntry["state"],
  [tone: "secondary" | "success" | "warning", text: string]
> = {
  queued: [
    "secondary",
    "You are in the queue. When enough tickets come back, we hold them for you and tell you under Notifications.",
  ],
  offered: ["success", ""],
  accepted: ["success", ""],
  declined: ["secondary", "You left this waitlist."],
  expired: [
    "secondary",
    "The offer ran out before you accepted it. You can join again from the event page.",
  ],
  closed: [
    "secondary",
    "This waitlist is closed. No more tickets will be offered.",
  ],
};

export function WaitlistCard({ entry }: { entry: WaitlistEntry }) {
  const { run, busy, error } = usePostPurchaseAction("/api/waitlist");
  const offered = entry.state === "offered";
  const [tone, text] = states[entry.state];
  const until = `${dhakaDate(entry.deadline)} (Asia/Dhaka)`;
  const tickets =
    entry.quantity === 1 ? "1 ticket" : `${entry.quantity} tickets`;
  return (
    <article id={entry.id} className="panel space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 lang={textLang(entry.event_title)} className="text-2xl">
            <Link href={`/events/${entry.event_slug}`} className="text-link">
              {entry.event_title}
            </Link>
          </h2>
          <p className="mt-1 tabular-nums">
            {tickets}, <span>{entry.category_name}</span>
          </p>
          <p className="subtle tabular-nums">
            {dhakaDay(entry.starts_at)}, {dhakaTime(entry.starts_at)}{" "}
            (Asia/Dhaka)
          </p>
        </div>
        <Badge variant={tone}>Status {entry.state}</Badge>
      </div>
      {offered ? (
        <Notice tone="success">
          <p className="text-base font-semibold">
            {entry.quantity === 1
              ? "1 ticket is held for you"
              : `${tickets} are held for you`}
          </p>
          <p>Accept and pay before {until}.</p>
        </Notice>
      ) : (
        <p>
          {entry.state === "accepted"
            ? `You accepted this offer. Tickets that are not paid for are held until ${until}.`
            : text}
        </p>
      )}
      {offered ? (
        <p className="subtle">
          Accepting takes you to checkout; nothing is charged yet. Declining
          gives up your place, and the tickets go to the next person.
        </p>
      ) : (
        entry.state === "queued" && (
          <p className="subtle">
            Leaving gives up your place. If you join again, you start at the
            end.
          </p>
        )
      )}
      {(entry.state === "queued" || offered || entry.booking_id) && (
        <div className="flex flex-wrap items-center gap-3">
          {offered && (
            <Button
              size="lg"
              disabled={busy}
              onClick={() => run({ action: "accept", entry_id: entry.id })}
            >
              Accept offer
            </Button>
          )}
          {(entry.state === "queued" || offered) && (
            <Button
              size={offered ? "lg" : "default"}
              disabled={busy}
              variant="outline"
              onClick={() => run({ action: "leave", entry_id: entry.id })}
            >
              {offered ? "Decline offer" : "Leave waitlist"}
            </Button>
          )}
          {entry.booking_id && (
            <Link
              href={`/checkout/${entry.booking_id}`}
              className={buttonVariants({
                variant: entry.state === "accepted" ? "default" : "outline",
              })}
            >
              Open checkout
            </Link>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}
