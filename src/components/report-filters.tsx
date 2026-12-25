"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { described, FieldHelp } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { dhakaDay, dhakaTime, textLang } from "@/lib/events";
import {
  daysIn,
  longestPeriod,
  reportHref,
  type HostReport,
} from "@/lib/reports";
import { cn } from "@/lib/utils";

type Shown = Pick<
  HostReport,
  "event_id" | "session_id" | "from" | "to" | "choices"
>;

/** A plain GET form. With JavaScript it checks the dates first and stays where
    the page is scrolled to. */
export function ReportFilters({ path, shown }: { path: string; shown: Shown }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [wrong, setWrong] = useState<string | null>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const sent = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    const { from, to } = sent;
    const problem =
      from > to
        ? "The last day must not be before the first."
        : daysIn({ from, to }) > longestPeriod
          ? `Choose at most ${longestPeriod} days.`
          : null;
    setWrong(problem);
    if (problem) return form.querySelector<HTMLElement>("[name=to]")?.focus();
    startTransition(() =>
      router.push(reportHref(sent, path), { scroll: false }),
    );
  }
  return (
    <form
      action={path}
      onSubmit={submit}
      aria-label="Choose a report"
      className="grid grid-cols-2 items-start gap-x-3 gap-y-4 rounded-xl border bg-card p-4 @3xl:grid-cols-4 @3xl:gap-x-4 @3xl:p-5"
    >
      {/* Another report brings its own values. The button stays out of this, so
          that it keeps the focus. */}
      <Fields
        key={JSON.stringify([
          shown.event_id,
          shown.session_id,
          shown.from,
          shown.to,
        ])}
        shown={shown}
        wrong={wrong}
      />
      <Button
        type="submit"
        variant="outline"
        // On a wide page it stands beside fields that have a label above them.
        className="col-span-2 @3xl:col-span-1 @3xl:mt-5"
      >
        {pending ? "Loading…" : "Show report"}
      </Button>
    </form>
  );
}

function Fields({ shown, wrong }: { shown: Shown; wrong: string | null }) {
  const [event, setEvent] = useState(shown.event_id ?? "");
  // Only the event on the page has its sessions here.
  const sessions =
    event && event === shown.event_id
      ? shown.choices.find(({ id }) => id === event)?.sessions
      : null;
  return (
    <>
      <div
        className={cn(
          "col-span-2 space-y-1.5",
          !shown.event_id && "@3xl:col-span-1",
        )}
      >
        <Label htmlFor="report-event">Event</Label>
        <Select
          id="report-event"
          name="event"
          value={event}
          onChange={({ target }) => setEvent(target.value)}
        >
          <option value="">All events</option>
          {shown.choices.map(({ id, title }) => (
            <option key={id} value={id} lang={textLang(title)}>
              {title || "Untitled draft"}
            </option>
          ))}
        </Select>
      </div>
      {!!sessions?.length && (
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="report-session">Session (Asia/Dhaka)</Label>
          <Select
            id="report-session"
            name="session"
            defaultValue={shown.session_id ?? ""}
          >
            <option value="">All sessions</option>
            {sessions.map(({ id, starts_at, canceled_at }) => (
              <option key={id} value={id}>
                {dhakaDay(starts_at)}, {dhakaTime(starts_at)}
                {canceled_at && " (canceled)"}
              </option>
            ))}
          </Select>
        </div>
      )}
      {(["from", "to"] as const).map((name) => {
        const error = name === "to" && wrong ? [wrong] : undefined;
        return (
          <div key={name} className="space-y-1.5">
            <Label htmlFor={`report-${name}`}>
              {name === "from" ? "First day" : "Last day"}
            </Label>
            <Input
              id={`report-${name}`}
              name={name}
              type="date"
              required
              min="2000-01-01"
              max="2999-12-31"
              defaultValue={shown[name]}
              {...described(`report-${name}`, error)}
            />
            <FieldHelp id={`report-${name}`} error={error} />
          </div>
        );
      })}
    </>
  );
}
