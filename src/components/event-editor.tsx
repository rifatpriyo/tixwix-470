"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  CheckCircledIcon,
  CircleIcon,
  ExclamationTriangleIcon,
} from "@radix-ui/react-icons";
import { CardPreview } from "@/components/event-card";
import { described, Field, FieldHelp } from "@/components/field";
import { LeaveGuard } from "@/components/leave-guard";
import { ShowtimeRows, TicketRows } from "@/components/event-rows";
import { PosterFallback } from "@/components/event-poster";
import { EventWork } from "@/components/event-work";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import {
  draftValues,
  missingFields,
  previewEvent,
  sameFields,
  sentValues,
  typedValues,
  type DraftValues,
} from "@/lib/event-draft";
import { fieldErrors } from "@/lib/errors";
import { draftSchema } from "@/lib/event-schemas";
import {
  categories,
  dhakaDate,
  posterUrl,
  type EventDetail,
  type EventRecord,
} from "@/lib/events";
import { readDraft, saveDraft, saveHall } from "@/lib/saved-draft";
import { cn } from "@/lib/utils";

type Result = {
  error?: string;
  fields?: Record<string, string[]>;
  event?: EventRecord;
  path?: string;
};
type Errors = Record<string, string[] | undefined>;
type Message = { text: string; bad?: boolean };

const maxPoster = 5 * 1024 * 1024;
const saved = "Draft saved. Submit it for review when you are ready.";
const typedIn = (values: DraftValues, form: HTMLFormElement) =>
  typedValues(values, new FormData(form));
/** The first save moves on to the event's own page. This tells that page to say
    that the draft was saved. */
let justSaved: string | null = null;

function Section({
  title,
  about,
  children,
}: {
  title: string;
  about?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="border-t pt-7 [legend+&]:border-0 [legend+&]:pt-0"
    >
      <h2 id={id} className="text-2xl">
        {title}
      </h2>
      {about && <p className="subtle mt-1 max-w-prose">{about}</p>}
      <div className="mt-5 grid gap-5 @xl:grid-cols-2">{children}</div>
    </section>
  );
}

export function EventEditor({
  event,
  owner,
  first,
  lists,
  seats = null,
  children,
}: {
  event?: EventDetail;
  /** For a new event, where the database can keep one private. */
  first?: "public";
  /** For a new event, where the database keeps lists of showtimes and tickets. */
  lists?: boolean;
  /** Whose unsaved changes these are. */
  owner: string;
  /** Seats for sale at the first price, when a hall decides its capacity. */
  seats?: number | null;
  /** The seating editor, which saves on its own. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  /** The answer to the last save, until the page brings something newer. */
  const [answer, setAnswer] = useState<EventDetail>();
  const record =
    answer && (!event || answer.version > event.version) ? answer : event;
  /** What the fields start with. A new key puts the values into them again. */
  const [start, setStart] = useState(() => ({
    key: 0,
    version: event?.version ?? null,
    values: draftValues(event, first, lists),
    restored: false,
  }));
  const [values, setValues] = useState(start.values);
  const [poster, setPoster] = useState(event?.poster ?? null);
  /** The chosen picture, before the site can show it. */
  const [picture, setPicture] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "submit" | "poster" | null>(null);
  const [dirty, setDirty] = useState(false);
  /** The hall below has changes that are not saved. */
  const [hall, setHall] = useState(false);
  const [message, setMessage] = useState<Message | null>(() =>
    event && justSaved === event.id ? { text: saved } : null,
  );
  const [errors, setErrors] = useState<Errors>({});
  /** The seating was saved, and this page does not have the new version yet. */
  const [refreshing, refresh] = useTransition();
  const [now] = useState(() => Date.now());
  const locked = record?.status === "pending_review";

  // Somebody saved this event elsewhere, for example its seating. Without
  // unsaved work the fields follow.
  if (event && !dirty && event.version > (start.version ?? 0)) {
    const next = draftValues(event);
    const same = sameFields(next, values);
    setStart({
      // Equal fields stay as they are, with the focus in them.
      key: same ? start.key : start.key + 1,
      version: event.version,
      values: same ?? next,
      restored: false,
    });
    setValues(same ?? next);
    setPoster(event.poster);
  }

  function put(next: DraftValues, path: string | null, restored: boolean) {
    setStart((old) => ({ ...old, key: old.key + 1, values: next, restored }));
    setValues(next);
    setPoster(path);
    setErrors({});
    setDirty(restored);
  }
  const opened = useRef({ event, locked, first, lists });
  useEffect(() => {
    justSaved = null;
    const restore = setTimeout(() => {
      const { event, locked, first, lists } = opened.current;
      if (locked) return;
      const plain = draftValues(event, first, lists);
      const kept = readDraft(owner, event?.id);
      if (kept && kept.version === (event?.version ?? null)) {
        put({ ...plain, ...kept.values }, kept.poster, true);
        return;
      }
      // Something may have been typed before this page was ready to listen.
      const typed = typedIn(plain, form.current!);
      if (JSON.stringify(typed) === JSON.stringify(plain)) return;
      setValues(typed);
      setDirty(true);
    });
    return () => clearTimeout(restore);
  }, [owner]);
  // Changes survive a reload and the Back button in this tab.
  const version = record?.version ?? null;
  useEffect(() => {
    if (dirty) saveDraft(owner, event?.id, { version, values, poster });
  }, [dirty, owner, event?.id, version, values, poster]);
  useEffect(
    () => () => {
      if (picture) URL.revokeObjectURL(picture);
    },
    [picture],
  );
  // Nothing can be used while a request runs, so the focus has to come back: to
  // the first field with something wrong, or else to where it was.
  const back = useRef<Element | null>(null);
  useEffect(() => {
    if (busy || !back.current) return;
    const wrong = form.current?.querySelector("[aria-invalid=true]");
    if (wrong || document.activeElement === document.body)
      ((wrong ?? back.current) as HTMLElement).focus();
    back.current = null;
  }, [busy, errors]);
  // The buttons are gone once the event is in review.
  const wasLocked = useRef(locked);
  useEffect(() => {
    if (locked && !wasLocked.current) status.current?.focus();
    wasLocked.current = locked;
  }, [locked]);

  function changed() {
    setMessage(null);
    setDirty(true);
  }
  /** Rows came or went. Errors are kept by row number, so they go too. */
  function reorder(rows: Pick<DraftValues, "sessions" | "tickets">) {
    setValues({ ...values, ...rows });
    setErrors({});
    changed();
  }
  async function send(path: string, data: unknown, method = "POST") {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result: Result = await response.json();
    if (!response.ok) {
      setErrors(result.fields ?? {});
      throw new Error(result.error ?? "The request failed. Try again.");
    }
    return result;
  }
  const fail = (error: unknown, fallback: string) =>
    setMessage({
      bad: true,
      text:
        error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : fallback,
    });

  async function save(data: DraftValues) {
    // The same rules as on the server, without the wait.
    const checked = draftSchema.safeParse(data);
    if (!checked.success) {
      back.current = document.activeElement;
      setErrors(fieldErrors(checked.error.issues));
      setMessage({ bad: true, text: "Check the highlighted fields." });
      return;
    }
    back.current = document.activeElement;
    setBusy("save");
    setMessage(null);
    setErrors({});
    try {
      const { event: next } = await send(
        record ? `/api/host/events/${record.id}` : "/api/host/events",
        { version, data, poster },
        record ? "PUT" : "POST",
      );
      if (!next) throw new Error("The draft could not be saved. Try again.");
      saveDraft(owner, event?.id, null);
      setDirty(false);
      setStart((old) => ({ ...old, restored: false }));
      setAnswer({
        ...previewEvent(record, data, now),
        ...next,
        poster,
      });
      setMessage({ text: saved });
      if (!record) {
        justSaved = next.id;
        router.replace(`/host/events/${next.id}`);
      }
      router.refresh();
    } catch (error) {
      fail(error, "Could not reach TixWix. Your changes are still here.");
    } finally {
      setBusy(null);
    }
  }
  async function submit() {
    if (!record) return;
    back.current = document.activeElement;
    setBusy("submit");
    setMessage(null);
    setErrors({});
    try {
      const { event: next } = await send(
        `/api/host/events/${record.id}/submit`,
        { version: record.version, action: "submit" },
      );
      setAnswer({ ...record, ...next });
      setMessage({
        text: "Submitted. An administrator reviews it next.",
      });
      router.refresh();
    } catch (error) {
      fail(error, "Could not reach TixWix. Try again.");
    } finally {
      setBusy(null);
    }
  }
  async function upload(file: File) {
    if (!record) return;
    if (file.size > maxPoster) {
      setErrors((all) => ({
        ...all,
        poster: ["This file is larger than 5 MB. Choose a smaller one."],
      }));
      return;
    }
    setBusy("poster");
    setMessage({ text: "Uploading the poster…" });
    setErrors((all) => ({ ...all, poster: undefined }));
    try {
      const data = new FormData();
      data.set("poster", file);
      const response = await fetch(`/api/host/events/${record.id}/poster`, {
        method: "POST",
        body: data,
      });
      const result: Result = await response.json();
      if (!response.ok || !result.path)
        throw new Error(result.error ?? "The upload failed. Try again.");
      setPoster(result.path);
      setPicture(URL.createObjectURL(file));
      setDirty(true);
      setMessage({ text: "Poster uploaded. Save the draft to use it." });
    } catch (error) {
      fail(error, "The upload failed. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const filled = values.tickets
    ? sentValues(values, record)
    : seats === null
      ? values
      : { ...values, capacity: String(seats) };
  const shown = previewEvent(record, filled, now);
  const sections = missingFields(filled);
  const left = sections.flatMap(({ missing }) => missing).length;
  const image =
    poster &&
    (picture ?? (poster === record?.poster && posterUrl(record, 640)));
  const others = {
    sessions: (record?.sessions.length ?? 1) - 1,
    tickets: (record?.tickets.length ?? 1) - 1,
  };
  type Text = Exclude<keyof DraftValues, "sessions" | "tickets">;
  const field = (name: Text, label: string) => ({
    name,
    label,
    defaultValue: start.values[name],
    error: errors[name],
  });
  // Why the event cannot be submitted yet, though the draft itself is saved.
  const hallNotSaved = (
    <>
      The hall has unsaved changes.{" "}
      <a href="#save-seating" className="text-link">
        Save it before you submit
      </a>
    </>
  );

  return (
    <div className="grid items-start gap-x-12 gap-y-12 @4xl:grid-cols-[minmax(0,1fr)_17rem]">
      <LeaveGuard
        on={dirty || hall}
        onLeave={() => {
          saveDraft(owner, event?.id, null);
          if (event) saveHall(owner, event.id, null);
          setDirty(false);
          setHall(false);
        }}
      />
      <div className="@container min-w-0">
        {record?.status === "published" && (
          <Notice tone="warning" className="mb-8">
            Saving any changes, including the poster, schedule or price, returns
            this event to draft and takes it off the public site until it is
            approved again. Looking at it here changes nothing.
          </Notice>
        )}
        {locked && (
          <Notice className="mb-8">
            An administrator is reviewing this event, so it cannot be edited
            now. The decision appears here and on your host dashboard.
          </Notice>
        )}
        {start.restored && dirty && (
          <Notice className="mb-8">
            <p>We put back changes that you had not saved.</p>
            <button
              type="button"
              className="text-link min-h-9"
              onClick={() => {
                saveDraft(owner, event?.id, null);
                put(
                  draftValues(record, first, lists),
                  record?.poster ?? null,
                  false,
                );
                setPicture(null);
              }}
            >
              {record ? "Use the saved version" : "Start empty"}
            </button>
          </Notice>
        )}
        <form
          key={start.key}
          ref={form}
          id="event-form"
          noValidate
          aria-busy={!!busy}
          // Fields come to rest clear of the header and the bar below.
          className="[&_:is(input,select,textarea)]:scroll-my-9"
          onSubmit={(e) => {
            e.preventDefault();
            void save(sentValues(typedIn(values, e.currentTarget), record));
          }}
          onChange={(e) => {
            const { name } = e.target as unknown as HTMLInputElement;
            // The poster has no name: it is sent on its own.
            if (!name) return;
            setValues(typedIn(values, e.currentTarget));
            setErrors((all) => ({ ...all, [name]: undefined }));
            changed();
          }}
        >
          <fieldset disabled={!!busy || locked} className="min-w-0 space-y-8">
            <legend className="sr-only">Event details</legend>
            <Section title="Basics">
              <div className="@xl:col-span-2">
                <Field {...field("title", "Event title")} maxLength={160} />
              </div>
              <div className="@xl:col-span-2">
                <Field
                  {...field("description", "Description")}
                  multiline
                  rows={7}
                  maxLength={8000}
                  hint="What happens, who is on, and what people should know before they come."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Category</Label>
                <Select
                  id="category"
                  name="category"
                  defaultValue={start.values.category}
                  {...described("category", errors.category, true)}
                >
                  <option value="">Choose a category</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category[0].toUpperCase() + category.slice(1)}
                    </option>
                  ))}
                </Select>
                <FieldHelp
                  id="category"
                  error={errors.category}
                  hint="It gives the event its colour and its kind of hall."
                />
              </div>
            </Section>
            {start.values.visibility && (
              <Section
                title="Who can see it"
                about="You can no longer change this once somebody has held or bought a ticket."
              >
                <fieldset className="grid gap-1 @xl:col-span-2">
                  <legend className="sr-only">Who can see it</legend>
                  {(
                    [
                      [
                        "public",
                        "Public",
                        "Everybody can find it and buy tickets.",
                      ],
                      [
                        "private",
                        "Private",
                        "Only guests you invite can see it and buy tickets. You invite them on the Guests page, after the first save.",
                      ],
                    ] as const
                  ).map(([value, name, about]) => (
                    <Label
                      key={value}
                      className="flex min-h-11 items-start gap-3 py-2 leading-snug"
                    >
                      <Checkbox
                        type="radio"
                        name="visibility"
                        value={value}
                        defaultChecked={start.values.visibility === value}
                      />
                      <span>
                        {name}
                        <span className="subtle mt-0.5 block font-normal">
                          {about}
                        </span>
                      </span>
                    </Label>
                  ))}
                </fieldset>
              </Section>
            )}
            <Section
              title="When and where"
              about={
                values.sessions
                  ? "All showtimes use the same hall and the same ticket types. One that somebody has booked changes under Schedule and refund policy."
                  : others.sessions > 0 &&
                    `This event has ${others.sessions + 1} sessions. The times below belong to the one on ${dhakaDate(record!.sessions[0].starts_at)}. The others stay as they are.`
              }
            >
              {values.sessions ? (
                <ShowtimeRows
                  rows={values.sessions}
                  event={record}
                  errors={errors}
                  onRows={(sessions) => reorder({ sessions })}
                />
              ) : (
                <>
                  <Field
                    {...field("starts_at", "Starts at (Asia/Dhaka)")}
                    type="datetime-local"
                  />
                  <Field
                    {...field("ends_at", "Ends at (Asia/Dhaka)")}
                    type="datetime-local"
                  />
                </>
              )}
              <Field {...field("venue_name", "Venue name")} maxLength={160} />
              {values.hall !== undefined && (
                <Field
                  {...field("hall", "Hall (optional)")}
                  maxLength={100}
                  hint="For a venue with more than one, for example Hall 2. Empty means the main hall."
                />
              )}
              <Field {...field("city", "City")} maxLength={100} />
              <div className="@xl:col-span-2">
                <Field
                  {...field("address", "Venue address")}
                  maxLength={500}
                  hint="Street and area. Add the entrance if there is more than one."
                />
              </div>
            </Section>
            <Section
              title="Tickets"
              about={
                values.tickets
                  ? "Up to 8 ticket types. An early-bird ticket is one with its own price, capacity and end of sale."
                  : others.tickets > 0 &&
                    `This event has ${others.tickets + 1} ticket categories. The fields below belong to ${record!.tickets[0].name || "the first one"}. ${seats === null ? "The others stay as they are." : "The others are under Seating, below."}`
              }
            >
              {values.tickets ? (
                <>
                  <TicketRows
                    rows={values.tickets}
                    event={record}
                    errors={errors}
                    onRows={(tickets) => reorder({ tickets })}
                  />
                  <Field
                    {...field("customer_limit", "Most tickets per customer")}
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="1"
                    max="20"
                    hint="From 1 to 20, counted over all showtimes. Empty means no limit."
                  />
                </>
              ) : (
                <>
                  <div className="@xl:col-span-2">
                    <Field
                      {...field("ticket_name", "Ticket category")}
                      maxLength={100}
                      hint="What people buy, for example Hall seat or General admission."
                    />
                  </div>
                  <Field
                    {...field("price", "Ticket price (BDT)")}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max="10000000"
                    hint="Enter 0 for a free event."
                  />
                  <Field
                    key={seats}
                    {...field("capacity", "Capacity")}
                    {...(seats !== null && {
                      readOnly: true,
                      defaultValue: seats,
                    })}
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="1"
                    max="10000000"
                    hint={
                      seats === null
                        ? "The most tickets for each session."
                        : "The seats for sale in the hall below decide this."
                    }
                  />
                </>
              )}
            </Section>
            <Section title="Poster">
              <div className="flex flex-wrap items-start gap-5 @xl:col-span-2">
                <span className="block aspect-4/5 w-24 shrink-0 overflow-hidden rounded-lg">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- A picture that is not public yet.
                    <img
                      src={image}
                      alt="Current poster"
                      className="size-full object-cover"
                    />
                  ) : (
                    <PosterFallback category="" />
                  )}
                </span>
                <div className="min-w-0 flex-1 basis-64 space-y-2">
                  <Label htmlFor="poster">Poster image</Label>
                  <Input
                    id="poster"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={!record}
                    className="py-1.5"
                    {...described("poster", errors.poster, true)}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void upload(file);
                    }}
                  />
                  <FieldHelp
                    id="poster"
                    error={errors.poster}
                    hint={
                      record
                        ? "JPEG, PNG or WebP, up to 5 MB. Upright pictures, 4 wide to 5 high, fill the card."
                        : "Save your first draft, then add a poster."
                    }
                  />
                  {poster && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.preventDefault();
                        setPoster(null);
                        setPicture(null);
                        changed();
                      }}
                    >
                      Remove poster
                    </Button>
                  )}
                </div>
              </div>
            </Section>
          </fieldset>
        </form>
        <div className="mt-8 border-t pt-7">
          {children && record ? (
            <EventWork
              value={{
                version: record.version,
                status: record.status,
                refreshing,
                refresh: () => refresh(() => router.refresh()),
                unsaved: setHall,
              }}
            >
              {children}
            </EventWork>
          ) : (
            <section aria-labelledby="seating">
              <h2 id="seating" className="text-2xl">
                Seating
              </h2>
              <p className="subtle mt-1 max-w-prose">
                Numbered seats are optional. Save your first draft with a ticket
                category, then draw the hall here.
              </p>
            </section>
          )}
        </div>
        <div className="bottom-bar sticky bottom-0 z-10 -mx-4 mt-10 flex flex-wrap items-center gap-x-5 gap-y-3 border-t bg-background px-4 py-3 sm:-mx-0 sm:px-0">
          <p
            ref={status}
            role="status"
            tabIndex={-1}
            className={cn(
              "flex min-w-0 flex-1 basis-60 items-center gap-2 text-sm font-medium outline-none empty:hidden",
              message?.bad && "text-destructive",
            )}
          >
            {message && (
              <>
                {message.bad ? (
                  <ExclamationTriangleIcon aria-hidden className="shrink-0" />
                ) : (
                  <CheckCircledIcon
                    aria-hidden
                    className="shrink-0 text-primary"
                  />
                )}
                <span>
                  {message.text === saved && hall ? (
                    <>Draft saved. {hallNotSaved}</>
                  ) : (
                    message.text
                  )}
                </span>
              </>
            )}
          </p>
          {!message && (
            <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
              {locked
                ? "In review."
                : dirty
                  ? "Unsaved changes. Save them before you submit."
                  : hall
                    ? hallNotSaved
                    : !record
                      ? "Nothing is saved yet."
                      : record.status === "published"
                        ? "Live as you see it here."
                        : left
                          ? "Saved. "
                          : "Everything is saved."}
              {/* On a phone the list is far below. */}
              {record &&
                !dirty &&
                !hall &&
                !locked &&
                record.status !== "published" &&
                left > 0 && (
                  <a href="#checklist" className="text-link">
                    {left === 1 ? "1 thing is" : `${left} things are`} still
                    missing
                  </a>
                )}
            </p>
          )}
          {!locked && (
            <div className="flex flex-1 gap-3 sm:flex-none">
              <Button
                type="submit"
                form="event-form"
                variant={dirty || !record ? "default" : "outline"}
                disabled={!!busy || refreshing}
                className="flex-1 px-4 sm:px-5"
              >
                {busy === "save" ? "Saving…" : "Save draft"}
              </Button>
              <Button
                variant={dirty || !record ? "outline" : "default"}
                disabled={
                  !!busy ||
                  refreshing ||
                  dirty ||
                  hall ||
                  !record ||
                  record.status === "published"
                }
                className="flex-1 px-4 sm:px-5"
                onClick={submit}
              >
                {busy === "submit" ? "Submitting…" : "Submit for review"}
              </Button>
            </div>
          )}
        </div>
      </div>
      <aside className="space-y-9 @4xl:sticky @4xl:top-24">
        <section aria-labelledby="card">
          <h2 id="card" className="mb-3 text-xl">
            On the public site
          </h2>
          <div className="max-w-sm rounded-xl border bg-card p-3 @4xl:max-w-64">
            <CardPreview
              event={{
                ...shown,
                title: shown.title || "Your event title",
                poster: image ? poster : null,
              }}
              poster={image || null}
            />
          </div>
          {values.visibility === "private" && (
            <p className="subtle mt-2">
              A private event is on no list. Only your guests can open its page.
            </p>
          )}
        </section>
        {!locked && (
          <section aria-labelledby="checklist">
            <h2 id="checklist" className="text-xl">
              Before you submit
            </h2>
            <p className="subtle mt-1 mb-3">
              {left
                ? `${left === 1 ? "1 thing is" : `${left} things are`} still missing.`
                : dirty
                  ? "Everything is filled in. Save the draft, then submit it."
                  : "Everything is filled in."}
            </p>
            <ul className="space-y-3 text-sm">
              {sections.map(({ title, missing }) => (
                <li key={title} className="flex gap-2.5">
                  {missing.length ? (
                    <CircleIcon
                      aria-hidden
                      className="mt-0.5 shrink-0 text-muted-foreground"
                    />
                  ) : (
                    <CheckCircledIcon
                      aria-hidden
                      className="mt-0.5 shrink-0 text-primary"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium">
                      {title}
                      <span className="sr-only">
                        {missing.length ? ", missing:" : ", complete"}
                      </span>
                    </p>
                    {missing.length > 0 && (
                      <p className="flex flex-wrap gap-x-3">
                        {missing.map(({ name, label }) => (
                          <button
                            key={name}
                            type="button"
                            className="text-link min-h-8"
                            onClick={() =>
                              document.getElementById(name)?.focus()
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </p>
                    )}
                  </div>
                </li>
              ))}
              <li className="flex gap-2.5">
                {poster ? (
                  <CheckCircledIcon
                    aria-hidden
                    className="mt-0.5 shrink-0 text-primary"
                  />
                ) : (
                  <CircleIcon
                    aria-hidden
                    className="mt-0.5 shrink-0 text-muted-foreground"
                  />
                )}
                <div>
                  <p className="font-medium">Poster</p>
                  {!poster && (
                    <p className="text-muted-foreground">
                      Optional. Without one, the card shows an empty stage.
                    </p>
                  )}
                </div>
              </li>
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
