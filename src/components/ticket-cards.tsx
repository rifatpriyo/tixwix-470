"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  DownloadIcon,
  EnterFullScreenIcon,
} from "@radix-ui/react-icons";
import * as DialogPrimitive from "radix-ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogCloseButton } from "@/components/ui/dialog";
import { SendTicket } from "@/components/send-ticket";
import { StubCard } from "@/components/ui/stub-card";
import { useScreenAwake } from "@/components/use-screen-awake";
import { admissionLabel, ticketCode, type Ticket } from "@/lib/checkout";
import { dhakaDay, dhakaTime, textLang } from "@/lib/events";
import { testMode } from "@/lib/test-mode";
import { cn } from "@/lib/utils";

export type TicketCard = { ticket: Ticket; qr: string | null };

const closed: Partial<Record<Ticket["status"], [stamp: string, why: string]>> =
  {
    canceled: ["Canceled", "This ticket does not let anyone in any more."],
    refund_pending: [
      "Refund in progress",
      "The code is switched off while the refund is on its way.",
    ],
    schedule_hold: [
      "On hold",
      "The date changed. Accept the new one to get a code, or ask for your money back.",
    ],
    passed_on: ["Passed on", "Your code for it no longer works."],
  };

/** One stub for each admission. Its code opens over the whole screen, bright,
    for the scanner at the door. */
export function TicketCards({
  cards,
  category,
  declined = false,
}: {
  cards: TicketCard[];
  category?: string;
  /** The buyer said no to a new date, so a ticket on hold waits for its refund.
      One that came back after the answer follows it as well. */
  declined?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const codes = useRef<(HTMLButtonElement | null)[]>([]);
  useScreenAwake(open);
  const passes = cards.flatMap(({ ticket, qr }, index) =>
    qr ? [{ ticket, qr, index }] : [],
  );
  const shown = passes.find(({ index }) => index === at) ?? passes[0];
  const place = passes.indexOf(shown);
  const turn = (by: number) => {
    const next = passes[place + by];
    if (next) setAt(next.index);
  };

  return (
    <>
      <ul className="grid items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ ticket, qr }, index) => {
          const label = admissionLabel(ticket);
          const [stamp, why] = closed[ticket.status] ?? [];
          const refused = declined && ticket.status === "schedule_hold";
          const gone = ticket.transfer?.passed_to;
          return (
            // It takes the focus when the button that had it is gone.
            <li
              key={ticket.id}
              tabIndex={-1}
              aria-label={label}
              className="min-w-0 rounded-xl outline-none"
            >
              <StubCard
                data-category={category}
                className="flex h-full flex-col [&>.stub-tail]:flex-1"
                tail={
                  <div className="flex h-full flex-col items-center gap-3">
                    {qr ? (
                      <>
                        <button
                          type="button"
                          ref={(button) => {
                            codes.current[index] = button;
                          }}
                          onClick={() => {
                            setAt(index);
                            setOpen(true);
                          }}
                          className="group flex w-full max-w-56 flex-col items-center gap-2 rounded-lg text-sm font-semibold"
                        >
                          <Image
                            src={qr}
                            unoptimized
                            alt={`Admission QR for ${label}`}
                            width={384}
                            height={384}
                            className="qr rounded-lg border border-input"
                          />
                          <span className="flex min-h-11 items-center gap-2 underline-offset-4 group-hover:underline">
                            <EnterFullScreenIcon aria-hidden />
                            Show at the door
                          </span>
                        </button>
                        <p className="text-center font-mono text-xs break-all text-muted-foreground">
                          {ticketCode(ticket.code)}
                        </p>
                        <a
                          href={`/api/tickets/${ticket.id}/download`}
                          download
                          aria-label={`Download ticket ${index + 1}`}
                          className={buttonVariants({
                            variant: "outline",
                            className: "w-full",
                          })}
                        >
                          <DownloadIcon aria-hidden />
                          Download ticket
                        </a>
                      </>
                    ) : (
                      <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
                        <p
                          className={cn(
                            "-rotate-3 rounded-md border-2 border-current px-4 py-1.5 font-display text-2xl font-bold",
                            ticket.status === "canceled"
                              ? "text-destructive"
                              : "text-muted-foreground",
                          )}
                        >
                          {stamp ?? "Not available"}
                        </p>
                        <p className="subtle w-full max-w-56 break-words">
                          {refused ? (
                            <>
                              You said no to the new date, and that counts for
                              this ticket too.{" "}
                              <a href="#booking-options" className="text-link">
                                Get your money back
                              </a>
                            </>
                          ) : (
                            why
                          )}
                          {ticket.status === "passed_on" && gone && (
                            <>
                              {" "}
                              It went to{" "}
                              <span className="font-medium text-foreground">
                                {gone}
                              </span>
                              .
                            </>
                          )}
                        </p>
                      </div>
                    )}
                    <SendTicket ticket={ticket} place={index + 1} />
                  </div>
                }
              >
                <p
                  lang={textLang(ticket.event_title)}
                  className="font-semibold break-words text-event"
                >
                  {ticket.event_title}
                </p>
                <h2
                  lang={textLang(ticket.label)}
                  className="mt-1 text-4xl break-words"
                >
                  {ticket.is_numbered ? ticket.label : ticket.category_name}
                </h2>
                <p className="mt-1 font-medium">
                  {ticket.is_numbered
                    ? ticket.category_name
                    : `Admission ${ticket.admission_number}`}
                </p>
                <p className="subtle mt-4 tabular-nums">
                  {dhakaDay(ticket.starts_at)}, {dhakaTime(ticket.starts_at)}
                  <br />
                  <span lang={textLang(ticket.venue_name)}>
                    {ticket.venue_name}
                  </span>
                </p>
                <p className="subtle mt-3">{testMode.ticket}</p>
                {ticket.checked_in_at && (
                  <p className="mt-3 text-sm font-medium">
                    Checked in {dhakaDay(ticket.checked_in_at)},{" "}
                    {dhakaTime(ticket.checked_in_at)}
                  </p>
                )}
              </StubCard>
            </li>
          );
        })}
      </ul>
      {shown && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Content
              data-theme="light"
              aria-describedby={undefined}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") turn(1);
                if (event.key === "ArrowLeft") turn(-1);
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                codes.current[shown.index]?.focus();
              }}
              className="fixed inset-0 z-50 flex flex-col items-center gap-4 overflow-y-auto bg-card p-4 text-center text-card-foreground duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
            >
              <div className="w-full px-12 pt-2">
                <DialogPrimitive.Title
                  lang={textLang(shown.ticket.label)}
                  className="text-4xl break-words"
                >
                  {admissionLabel(shown.ticket)}
                </DialogPrimitive.Title>
                <p className="mt-2 font-medium tabular-nums">
                  <span lang={textLang(shown.ticket.event_title)}>
                    {shown.ticket.event_title}
                  </span>
                  <br />
                  {dhakaDay(shown.ticket.starts_at)},{" "}
                  {dhakaTime(shown.ticket.starts_at)}
                </p>
              </div>
              <Image
                src={shown.qr}
                unoptimized
                alt={`Admission QR for ${admissionLabel(shown.ticket)}`}
                width={384}
                height={384}
                data-testid="door-code"
                className="qr my-auto max-w-[min(100%,58dvh)]"
              />
              <p className="font-mono text-sm break-all">
                {ticketCode(shown.ticket.code)}
              </p>
              {passes.length > 1 && (
                <div className="flex w-full max-w-md items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    aria-disabled={place === 0}
                    onClick={() => turn(-1)}
                  >
                    <ArrowLeftIcon aria-hidden />
                    Previous
                  </Button>
                  <p role="status" className="text-sm font-medium tabular-nums">
                    <span className="sr-only">
                      {admissionLabel(shown.ticket)},{" "}
                    </span>
                    {place + 1} of {passes.length}
                  </p>
                  <Button
                    variant="outline"
                    aria-disabled={place === passes.length - 1}
                    onClick={() => turn(1)}
                  >
                    Next
                    <ArrowRightIcon aria-hidden />
                  </Button>
                </div>
              )}
              <DialogCloseButton className="top-4 right-4 border border-input text-foreground" />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </Dialog>
      )}
    </>
  );
}
