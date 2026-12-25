"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { StarFilledIcon, StarIcon } from "@radix-ui/react-icons";
import { described, FieldHelp } from "@/components/field";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Stars } from "@/components/stars";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { WrittenText } from "@/components/written-text";
import { dhakaDay, textLang } from "@/lib/events";
import {
  authorName,
  characters,
  mostCharacters,
  sortVisits,
  starCount,
  type OwnRating,
  type Visit,
} from "@/lib/ratings";

type Draft = { stars: number | null; body: string };

/** Five radio buttons under five stars, so arrow keys and screen readers work
    as they do everywhere. */
function StarPicker({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: number | null;
  onChange: (stars: number) => void;
  error?: string;
}) {
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="text-sm font-medium">Your stars</legend>
      <div className="mt-1 -ml-2 flex flex-wrap items-center">
        {[1, 2, 3, 4, 5].map((stars) => {
          const Icon = value && stars <= value ? StarFilledIcon : StarIcon;
          return (
            <label
              key={stars}
              className="relative grid size-12 place-items-center rounded-md hover:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <Icon aria-hidden className="size-7" />
              <Checkbox
                type="radio"
                name="stars"
                value={stars}
                checked={value === stars}
                onChange={() => onChange(stars)}
                aria-label={starCount(stars)}
                aria-invalid={!!error}
                className="absolute inset-0 size-full opacity-0"
              />
            </label>
          );
        })}
        <span aria-hidden className="ml-2 text-sm text-muted-foreground">
          {value ? starCount(value) : !error && "None chosen yet"}
        </span>
      </div>
      <FieldHelp id={id} error={error ? [error] : undefined} />
    </fieldset>
  );
}

function RatingForm({
  visit,
  name,
  first,
  onChange,
  onSent,
}: {
  visit: Visit;
  name: string | null;
  first: Draft;
  /** Keeps what was typed when the dialog is closed by accident. */
  onChange: (draft: Draft) => void;
  onSent: (review: OwnRating) => void;
}) {
  const { run, sending, error, fields } = usePostPurchaseAction<{
    review: OwnRating;
  }>("/api/me/reviews");
  const [{ stars, body }, setDraft] = useState(first);
  const [noStars, setNoStars] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const left = mostCharacters - characters(body);
  const tooLong =
    left < 0
      ? `The text is ${-left} ${left === -1 ? "character" : "characters"} too long.`
      : undefined;
  // The button is switched off while it works, and loses the focus then.
  useEffect(() => {
    if (error && !sending) button.current?.focus();
  }, [error, sending]);

  function change(next: Partial<Draft>) {
    const draft = { stars, body, ...next };
    setDraft(draft);
    onChange(draft);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNoStars(!stars);
    if (!stars || tooLong)
      return form.current
        ?.querySelector<HTMLElement>(stars ? "textarea" : "input")
        ?.focus();
    void run(
      { event_id: visit.event_id, stars, body },
      ({ review }) => review && onSent(review),
    );
  }
  const text = `review-${visit.event_id}`;
  const wrong = tooLong ? [tooLong] : fields?.body;
  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      aria-busy={sending}
      className="grid min-w-0 gap-4"
    >
      <StarPicker
        id={`stars-${visit.event_id}`}
        value={stars}
        onChange={(stars) => {
          setNoStars(false);
          change({ stars });
        }}
        error={noStars ? "Choose 1 to 5 stars." : fields?.stars?.[0]}
      />
      <div className="space-y-2">
        <Label htmlFor={text}>What should others know? (optional)</Label>
        <Textarea
          id={text}
          name="body"
          rows={4}
          dir="auto"
          value={body}
          onChange={(event) => change({ body: event.target.value })}
          className="max-h-60"
          {...described(text, wrong, left <= 100 && left >= 0)}
        />
        <FieldHelp
          id={text}
          error={wrong}
          hint={
            left <= 100 &&
            left >= 0 &&
            `${left} ${left === 1 ? "character" : "characters"} left`
          }
        />
      </div>
      {error && !fields && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <p className="text-sm break-words">
        Everybody can read this, with your name:{" "}
        <strong lang={textLang(authorName(name))}>{authorName(name)}</strong>
      </p>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Go back
          </Button>
        </DialogClose>
        <Button ref={button} type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send review"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Thanks({ visit, review }: { visit: Visit; review: OwnRating }) {
  return (
    <>
      <p className="text-sm">
        {review.hidden_reason !== null
          ? "Your changes are saved. Your review stays hidden until an administrator shows it again."
          : visit.slug
            ? "Everybody can read your review now. You can change it at any time."
            : "Your review is saved. The event is not public right now, so its reviews are not either."}
      </p>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant={visit.slug ? "outline" : "default"}>Done</Button>
        </DialogClose>
        {visit.slug && (
          <Link
            href={`/events/${visit.slug}#reviews`}
            className={buttonVariants()}
          >
            See the event’s reviews
          </Link>
        )}
      </DialogFooter>
    </>
  );
}

/** One dialog for a whole list. The event that somebody reviews moves to another
    place on the page, or off it, while the dialog still says thank you. */
function useReviewDialog(name: string | null) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<OwnRating | null>(null);
  const drafts = useRef(new Map<string, Draft>());
  const [first, setFirst] = useState<Draft>({ stars: null, body: "" });
  const list = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** The event whose button should have the focus. */
  const lead = useRef<string | null>(null);
  const goOn = () =>
    (
      note.current ??
      list.current?.querySelector<HTMLElement>(
        `[data-review="${lead.current}"]`,
      )
    )?.focus();
  useEffect(() => {
    if (open && sent) title.current?.focus();
  }, [open, sent]);
  // The button that was pressed is another one once the page has the review.
  useEffect(() => {
    if (!open && lead.current && document.activeElement === document.body)
      goOn();
  });

  return {
    list,
    /** Given to what takes the focus when there is no button any more. */
    note,
    /** What was sent last, after the dialog is closed. */
    done: open || !sent ? null : visit,
    button: (visit: Visit) => (
      <Button
        data-review={visit.event_id}
        variant={visit.review ? "outline" : "default"}
        className="needs-script"
        onClick={() => {
          lead.current = visit.event_id;
          setVisit(visit);
          setFirst(
            drafts.current.get(visit.event_id) ?? {
              stars: visit.review?.stars ?? null,
              body: visit.review?.body ?? "",
            },
          );
          setSent(null);
          setOpen(true);
        }}
        onBlur={() => {
          if (!open) lead.current = null;
        }}
      >
        {visit.review ? "Edit your review" : "Write a review"}
        <span className="sr-only"> of {visit.event_title}</span>
      </Button>
    ),
    dialog: visit && (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            goOn();
          }}
        >
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {sent
              ? "Thank you"
              : visit.review
                ? "Edit your review"
                : "How was it?"}
          </DialogTitle>
          <DialogDescription className="min-w-0 break-words">
            <span
              lang={textLang(visit.event_title)}
              className="font-medium text-foreground"
            >
              {visit.event_title}
            </span>
            <br />
            <span className="tabular-nums">{dhakaDay(visit.starts_at)}</span>
          </DialogDescription>
          {sent ? (
            <Thanks visit={visit} review={sent} />
          ) : (
            <RatingForm
              key={visit.event_id}
              visit={visit}
              name={name}
              first={first}
              onChange={(draft) => drafts.current.set(visit.event_id, draft)}
              onSent={(review) => {
                drafts.current.delete(visit.event_id);
                setSent(review);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    ),
  };
}

function EventFacts({ visit }: { visit: Visit }) {
  return (
    <>
      <h3 lang={textLang(visit.event_title)} className="text-xl wrap-anywhere">
        {visit.event_title}
      </h3>
      <p className="subtle break-words">
        <span className="tabular-nums">{dhakaDay(visit.starts_at)}</span>
        {visit.venue_name && (
          <>
            {" · "}
            <span lang={textLang(visit.venue_name)}>{visit.venue_name}</span>
          </>
        )}
      </p>
    </>
  );
}
function WaitingCard({
  visit,
  children,
}: {
  visit: Visit;
  children: React.ReactNode;
}) {
  return (
    <Card asChild>
      <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5">
        <div className="min-w-0">
          <EventFacts visit={visit} />
        </div>
        {children}
      </li>
    </Card>
  );
}

/** On My tickets: events that this person went to and has not reviewed. Nothing
    when there are none. */
export function HowWasIt({
  visits = [],
  name = null,
}: {
  visits?: Visit[];
  name?: string | null;
}) {
  const { list, note, done, button, dialog } = useReviewDialog(name);
  return (
    <div ref={list} className="[&:not(:empty)]:mt-12">
      {done && (
        <p ref={note} tabIndex={-1} className="mb-4 break-words outline-none">
          Your review of{" "}
          <span lang={textLang(done.event_title)}>{done.event_title}</span> is
          saved. You can change it under{" "}
          <Link href="/dashboard/reviews" className="text-link">
            My reviews
          </Link>
          .
        </p>
      )}
      {visits.length > 0 && (
        <section aria-labelledby="how-was-it">
          <h2 id="how-was-it" className="mb-4 text-2xl">
            How was it?
          </h2>
          <ul className="grid gap-3">
            {visits.map((visit) => (
              <WaitingCard key={visit.event_id} visit={visit}>
                {button(visit)}
              </WaitingCard>
            ))}
          </ul>
        </section>
      )}
      {dialog}
    </div>
  );
}

/** On My reviews: the events that wait for a review, and what was written. */
export function ReviewLists({
  visits,
  name,
}: {
  visits: Visit[];
  name: string | null;
}) {
  const { list, button, dialog } = useReviewDialog(name);
  const { waiting, written } = sortVisits(visits);
  return (
    <div ref={list} className="space-y-12">
      {waiting.length > 0 && (
        <section aria-labelledby="waiting">
          <h2 id="waiting" className="mb-4 text-2xl">
            How was it?
          </h2>
          <ul className="grid gap-3">
            {waiting.map((visit) => (
              <WaitingCard key={visit.event_id} visit={visit}>
                {button(visit)}
              </WaitingCard>
            ))}
          </ul>
        </section>
      )}
      {written.length > 0 && (
        <section aria-labelledby="written">
          <h2 id="written" className="text-2xl">
            Your reviews
          </h2>
          <ul className="mt-2 divide-y">
            {written.map((visit) => (
              <li key={visit.event_id} className="grid gap-3 py-6">
                <div className="min-w-0">
                  <EventFacts visit={visit} />
                </div>
                <Stars value={visit.review.stars} />
                {visit.review.body && (
                  <WrittenText>{visit.review.body}</WrittenText>
                )}
                {visit.review.hidden_reason !== null && (
                  <Notice tone="warning">
                    <p className="font-medium">
                      An administrator hid this review. Nobody else can read it.
                    </p>
                    <p>Their reason:</p>
                    <WrittenText>{visit.review.hidden_reason}</WrittenText>
                    <p>
                      You can change it. It stays hidden until an administrator
                      shows it again.
                    </p>
                  </Notice>
                )}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {button(visit)}
                  {visit.slug && (
                    <Link
                      href={`/events/${visit.slug}#reviews`}
                      className="text-link inline-flex min-h-11 items-center"
                    >
                      See the event
                      <span className="sr-only"> {visit.event_title}</span>
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialog}
    </div>
  );
}
