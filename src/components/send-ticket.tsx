"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PaperPlaneIcon } from "@radix-ui/react-icons";
import { Field } from "@/components/field";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { ShareButton } from "@/components/share-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { admissionLabel, type Ticket } from "@/lib/checkout";
import { dhakaDate, dhakaDay, dhakaTime, textLang } from "@/lib/events";
import { canSend, type Transfer, type TransferState } from "@/lib/transfers";

type Offer = Pick<Transfer, "id" | "to_email" | "expires_at">;
type Answer = { transfer: Transfer };

/** How it stands when somebody wants an offer back. All but the first mean that
    something else happened before. */
const ended: Record<Exclude<TransferState, "pending">, string> = {
  canceled: "You took the offer back.",
  accepted: "It was too late: they have accepted the ticket.",
  declined: "They had already said no. The ticket is still yours.",
  expired: "The offer had already run out. The ticket is still yours.",
  closed: "The offer had already ended.",
};

/** Which ticket it is, in the dialog. */
function About({ ticket }: { ticket: Ticket }) {
  const label = admissionLabel(ticket);
  return (
    <DialogDescription className="min-w-0 break-words">
      <span lang={textLang(label)} className="font-medium text-foreground">
        {label}
      </span>
      <br />
      <span lang={textLang(ticket.event_title)}>{ticket.event_title}</span>
      <br />
      <span className="tabular-nums">
        {dhakaDay(ticket.starts_at)}, {dhakaTime(ticket.starts_at)} (Asia/Dhaka)
      </span>
    </DialogDescription>
  );
}

function OfferForm({
  ticket,
  onSent,
}: {
  ticket: Ticket;
  onSent: (offer: Offer) => void;
}) {
  const { run, sending, error, fields } = usePostPurchaseAction<Answer>(
    `/api/tickets/${ticket.id}/transfer`,
  );
  const form = useRef<HTMLFormElement>(null);
  // The button is switched off while it works, and loses the focus then.
  useEffect(() => {
    if (error && !sending) form.current?.querySelector("input")?.focus();
  }, [error, sending]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    void run({ email }, ({ transfer }) => transfer && onSent(transfer));
  }
  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      aria-busy={sending}
      className="grid min-w-0 gap-4"
    >
      <Field
        id={`send-${ticket.id}`}
        name="email"
        type="email"
        label="Their email address"
        autoComplete="off"
        required
        maxLength={254}
        error={fields?.email}
      />
      <ul className="list-disc space-y-1.5 pl-5 text-sm">
        <li>Until they accept, the ticket is yours and your code works.</li>
        <li>
          When they accept, they get a new code. Yours stops working, also on a
          ticket you downloaded, and you cannot undo that.
        </li>
        <li>
          {ticket.booking_id
            ? "Refunds still go to you, because you paid."
            : "Refunds go to the person who bought the ticket."}
        </li>
      </ul>
      {error && !fields?.email && (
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
        <Button type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send offer"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** What can be done while a ticket waits for an answer. */
function OfferActions({
  offer,
  ticket,
  suffix = "",
  busy,
  onTakeBack,
}: {
  offer: Offer;
  ticket: Ticket;
  /** Tells the buttons of one card from those of the next. */
  suffix?: string;
  busy: boolean;
  onTakeBack: () => void;
}) {
  return (
    <div className="grid w-full min-w-0 gap-3">
      <ShareButton
        size="default"
        // In the dialog it is what has to be done next.
        variant={suffix ? "outline" : "default"}
        className="flex min-w-0 flex-col items-stretch gap-0 text-center [&>[role=status]:not(:empty)]:mt-2"
        title={`A ticket for ${ticket.event_title}`}
        text={`I want to give you a ticket for ${ticket.event_title}. Sign in to TixWix with the address I sent it to, and accept it.`}
        path={`/transfers/${offer.id}`}
        aria-label={suffix ? `Share link${suffix}` : undefined}
      >
        Share link
      </ShareButton>
      <Button
        variant="outline"
        className="needs-script"
        disabled={busy}
        aria-label={suffix ? `Take offer back${suffix}` : undefined}
        onClick={onTakeBack}
      >
        Take offer back
      </Button>
    </div>
  );
}

const Failed = ({ error }: { error: string }) =>
  error && (
    <Notice tone="danger" role="alert">
      {error}
    </Notice>
  );

/** Under a ticket: the button that offers it to somebody else, or who it waits
    for. The database decides what is possible, and one without the migration for
    it sends no `transfer`: then there is nothing here. */
export function SendTicket({
  ticket,
  place,
}: {
  ticket: Ticket;
  /** Its number on the page, for the names of its buttons. */
  place: number;
}) {
  const [open, setOpen] = useState(false);
  /** The answer to the form, until the page has it too. */
  const [sent, setSent] = useState<Offer | null>(null);
  const [end, setEnd] = useState<keyof typeof ended | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const send = useRef<HTMLButtonElement>(null);
  const waiting = useRef<HTMLParagraphElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** Only somebody who did something here is led on. */
  const acted = useRef(false);

  const offer = ticket.transfer?.offer ?? null;
  const shown = offer ?? sent;
  const take = usePostPurchaseAction<Answer>(`/api/transfers/${shown?.id}`);
  const lead = () => {
    const card = root.current?.closest("li");
    (
      (end && end !== "canceled" && note.current) ||
      send.current ||
      waiting.current ||
      card
    )?.focus();
  };

  // The button that was pressed is gone when its work is done. The reading goes
  // on from what came in its place.
  const now = [offer?.id, ticket.status, end].join();
  const before = useRef(now);
  useEffect(() => {
    if (before.current === now) return;
    before.current = now;
    if (acted.current && document.activeElement === document.body) lead();
  });
  // It opens with the form, so an offer in it has just been made.
  const id = shown?.id;
  useEffect(() => {
    if (open && id) title.current?.focus();
  }, [open, id]);

  if (!ticket.transfer) return null;
  const { refusal } = ticket.transfer;
  const takeBack = () => {
    acted.current = true;
    void take.run({ action: "cancel" }, ({ transfer }) => {
      if (!transfer || transfer.state === "pending") return;
      setEnd(transfer.state);
      setSent(null);
      setOpen(false);
    });
  };
  const until = shown && (
    <span className="tabular-nums">
      {dhakaDate(shown.expires_at)} (Asia/Dhaka)
    </span>
  );
  return (
    <div ref={root} className="flex w-full min-w-0 flex-col gap-3 text-center">
      {canSend(ticket) && (
        <Button
          ref={send}
          variant="outline"
          className="needs-script"
          aria-label={`Send ticket ${place}`}
          onClick={() => {
            acted.current = true;
            setSent(null);
            setEnd(null);
            setOpen(true);
          }}
        >
          <PaperPlaneIcon aria-hidden />
          Send ticket
        </Button>
      )}
      {offer && (
        <div className="grid min-w-0 gap-3 border-t pt-4">
          <div className="min-w-0 text-sm">
            <p
              ref={waiting}
              tabIndex={-1}
              className="font-medium break-words outline-none"
            >
              Waiting for {offer.to_email}
            </p>
            <p className="mt-1 text-muted-foreground">
              Until {until}. Your code works until they accept.
            </p>
          </div>
          <OfferActions
            offer={offer}
            ticket={ticket}
            suffix={` for ticket ${place}`}
            busy={take.busy}
            onTakeBack={takeBack}
          />
          {!open && <Failed error={take.error} />}
        </div>
      )}
      {/* The other cards that cannot be sent already show why. */}
      {refusal && ticket.status === "valid" && !ticket.checked_in_at && (
        <p className="subtle">{refusal}</p>
      )}
      <p
        ref={note}
        role="status"
        tabIndex={-1}
        className="text-sm outline-none empty:hidden"
      >
        {end && ended[end]}
      </p>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            lead();
          }}
        >
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="min-w-0 break-words outline-none"
          >
            {shown ? `Waiting for ${shown.to_email}` : "Send ticket"}
          </DialogTitle>
          <About ticket={ticket} />
          <p role="status" className="sr-only">
            {shown && "The offer is made."}
          </p>
          {shown ? (
            <>
              <div className="space-y-2 text-sm">
                <p>
                  They can accept it until {until}. Your code works until they
                  do.
                </p>
                <p className="font-medium">
                  TixWix does not send emails yet, so send them the link
                  yourself. Only an account with this address can open it.
                </p>
              </div>
              <OfferActions
                offer={shown}
                ticket={ticket}
                busy={take.busy}
                onTakeBack={takeBack}
              />
              <Failed error={take.error} />
            </>
          ) : (
            <OfferForm ticket={ticket} onSent={setSent} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
