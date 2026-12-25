"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { described, FieldHelp } from "@/components/field";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { mutate } from "@/lib/client-api";
import { textLang } from "@/lib/events";
import { characters, mostNote, reasons, type Visit } from "@/lib/ratings";
import { withReturn } from "@/lib/return-path";

/** The site's header says it. The page itself is the same for everybody. */
const signedIn = () => !!document.querySelector("[data-signed-in]");

/** The id of this person's own review of the event, or null. */
async function ownReview(event: string, signal: AbortSignal) {
  for (let page = 1; page <= 10; page++) {
    const reply = await fetch(`/api/me/reviews?page=${page}`, { signal });
    if (!reply.ok) return null;
    const { visits, has_more }: { visits: Visit[]; has_more: boolean } =
      await reply.json();
    const visit = visits.find(({ event_id }) => event_id === event);
    if (visit || !has_more) return visit?.review?.id ?? null;
  }
  return null;
}
const Own = createContext<string | null>(null);

/** Around the reviews of an event. Which one is the reader's own is asked in the
    browser, after the page, and only when somebody is signed in. */
export function KnowsOwnReview({
  event,
  children,
}: {
  event: string;
  children: React.ReactNode;
}) {
  const [own, setOwn] = useState<string | null>(null);
  useEffect(() => {
    if (!signedIn()) return;
    const asking = new AbortController();
    // Without an answer "Report" stays, and the database refuses it then.
    ownReview(event, asking.signal).then(setOwn, () => {});
    return () => asking.abort();
  }, [event]);
  return <Own value={own}>{children}</Own>;
}

function ReportForm({
  id,
  onSent,
  onSignedOut,
}: {
  id: string;
  onSent: () => void;
  onSignedOut: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState<{ reason?: string; note?: string }>({});
  const form = useRef<HTMLFormElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (error && !sending) button.current?.focus();
  }, [error, sending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const reason = values.get("reason");
    const note = String(values.get("note"));
    const found = {
      reason: reason ? undefined : "Choose a reason.",
      note:
        characters(note) > mostNote
          ? `Write at most ${mostNote} characters.`
          : undefined,
    };
    setWrong(found);
    if (found.reason || found.note)
      return form.current
        ?.querySelector<HTMLElement>(found.reason ? "input" : "textarea")
        ?.focus();
    setSending(true);
    setError("");
    try {
      const answer = await mutate<{ reported: true; code: string }>(
        `/api/reviews/${id}/report`,
        { reason, note },
      );
      if (answer.code === "UNAUTHENTICATED") onSignedOut();
      else if (answer.error) setError(answer.error);
      else onSent();
    } catch {
      setError("The report could not be sent. Check your connection.");
    }
    setSending(false);
  }
  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      aria-busy={sending}
      className="grid min-w-0 gap-4"
    >
      <fieldset aria-describedby={wrong.reason ? `why-${id}-error` : undefined}>
        <legend className="text-sm font-medium">What is wrong with it?</legend>
        <div className="mt-1 grid">
          {Object.entries(reasons).map(([value, words]) => (
            <Label
              key={value}
              className="flex min-h-11 items-center gap-3 leading-snug font-normal"
            >
              <Checkbox
                type="radio"
                name="reason"
                value={value}
                aria-invalid={!!wrong.reason}
                onChange={() => setWrong({ ...wrong, reason: undefined })}
              />
              {words}
            </Label>
          ))}
        </div>
        <FieldHelp
          id={`why-${id}`}
          error={wrong.reason ? [wrong.reason] : undefined}
        />
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor={`note-${id}`}>
          Anything the administrator should know? (optional)
        </Label>
        <Textarea
          id={`note-${id}`}
          name="note"
          rows={2}
          dir="auto"
          className="max-h-48"
          {...described(`note-${id}`, wrong.note ? [wrong.note] : undefined)}
        />
        <FieldHelp
          id={`note-${id}`}
          error={wrong.note ? [wrong.note] : undefined}
        />
      </div>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Go back
          </Button>
        </DialogClose>
        <Button ref={button} type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send report"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Under a review on the event's page: a way to report it, or to one's own. */
export function ReportReview({ id, name }: { id: string; name: string }) {
  const own = useContext(Own) === id;
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"form" | "sent" | "sign-in">("form");
  /** Where to come back to after signing in. */
  const [back, setBack] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open && state === "sent") title.current?.focus();
  }, [open, state]);
  if (own)
    return (
      <p className="text-sm">
        This is your review.{" "}
        <Link href="/dashboard/reviews" className="text-link">
          Edit your review
        </Link>
      </p>
    );
  const askToSignIn = () => {
    const { pathname, search } = window.location;
    setBack(`${pathname}${search}#reviews`);
    setState("sign-in");
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setState("form");
          if (!signedIn()) askToSignIn();
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="needs-script -my-1 -ml-3 justify-self-start text-muted-foreground"
        >
          Report
          <span className="sr-only"> the review by {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle ref={title} tabIndex={-1} className="outline-none">
          {state === "sent" ? "Thank you" : "Report this review"}
        </DialogTitle>
        <DialogDescription className="min-w-0 wrap-anywhere">
          {state === "sent" ? (
            "An administrator will read it."
          ) : (
            <>
              By <span lang={textLang(name)}>{name}</span>
            </>
          )}
        </DialogDescription>
        {state === "form" ? (
          <ReportForm
            id={id}
            onSent={() => setState("sent")}
            onSignedOut={askToSignIn}
          />
        ) : state === "sent" ? (
          <DialogFooter>
            <DialogClose asChild>
              <Button>Done</Button>
            </DialogClose>
          </DialogFooter>
        ) : (
          <>
            <p className="text-sm">
              Sign in to report a review. You come back to this event.
            </p>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Go back</Button>
              </DialogClose>
              <Link
                href={withReturn("/login", back)}
                className={buttonVariants()}
              >
                Sign in
              </Link>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
