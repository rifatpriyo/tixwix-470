"use client";

import { Cross2Icon, PaperPlaneIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { WrittenText } from "@/components/written-text";
import {
  greeting,
  inLanguageOf,
  mostEarlier,
  mostOfEarlier,
  mostQuestion,
  notCovered,
  type AssistantAnswer,
  type EarlierMessage,
} from "@/lib/assistant";
import {
  addTurn,
  forgetChat,
  setChatSlot,
  useChat,
  useSignedIn,
  type ChatPlace,
  type Turn,
} from "@/lib/chat";
import { mutate } from "@/lib/client-api";
import { textLang } from "@/lib/events";
import { withReturn } from "@/lib/return-path";

const said = (turn: Turn) =>
  turn.answer ?? inLanguageOf(turn.question, notCovered);
/** Something to press instead of an empty page. */
const beginnings = (place: ChatPlace | null) =>
  place?.booking
    ? [
        "When and where is it?",
        "Can I get my money back?",
        "Can I give a ticket to a friend?",
      ]
    : place
      ? [
          "When and where is it?",
          "How much is a ticket?",
          "Can I get a refund?",
        ]
      : [
          "Which events are coming up?",
          "How do I book tickets?",
          "How do refunds work?",
        ];

function Asked({ children }: { children: string }) {
  return (
    <div className="ml-auto w-fit max-w-[85%] rounded-lg border border-input bg-secondary px-4 py-2.5 text-secondary-foreground">
      <span className="sr-only">You: </span>
      <WrittenText>{children}</WrittenText>
    </div>
  );
}
function Answered({ children }: { children: React.ReactNode }) {
  return (
    <div className="mr-auto w-fit max-w-[92%] space-y-3 rounded-lg border bg-card px-4 py-2.5 text-card-foreground">
      <span className="sr-only">Assistant: </span>
      {children}
    </div>
  );
}
function Answer({ turn, here }: { turn: Turn; here: ChatPlace | null }) {
  // On the page of the booking the step itself is under the answer.
  const elsewhere =
    (turn.suggestion === "refund" ||
      // Without an answer it is only a guess that something is wrong.
      (turn.suggestion === "complaint" && !!turn.answer)) &&
    !(turn.booking && turn.booking === here?.booking);
  return (
    <Answered>
      <WrittenText>{said(turn)}</WrittenText>
      {!!turn.events?.length && (
        <div className="flex flex-wrap gap-2">
          {turn.events.map(({ slug, title }) => (
            <Link
              key={slug}
              href={`/events/${slug}`}
              lang={textLang(title)}
              className={buttonVariants({
                variant: "outline",
                size: "sm",
                className: "h-auto min-h-9 py-1 whitespace-normal",
              })}
            >
              {title}
            </Link>
          ))}
        </div>
      )}
      {elsewhere && (
        <p>
          For your own booking, open it from{" "}
          <Link href="/dashboard/tickets" className="text-link">
            My tickets
          </Link>
          .
        </p>
      )}
      {turn.sources.length > 0 && (
        <div className="subtle">
          <p>Based on:</p>
          <ul className="list-disc pl-5">
            {turn.sources.map((title, place) => (
              <li key={place} lang={textLang(title)} className="wrap-anywhere">
                {title}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Answered>
  );
}

/** The conversation with the assistant. Beside the page where there is room, and
    in front of all of it on a phone. */
export function AssistantChat({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { turns, place } = useChat();
  const signedIn = useSignedIn();
  const pathname = usePathname();
  const [waiting, setWaiting] = useState<string>();
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const known = signedIn && !expired;

  useEffect(() => {
    const it = dialog.current!;
    if (!open || it.open) return;
    if (window.matchMedia("(width < 40rem)").matches) it.showModal();
    else it.show();
    field.current?.focus();
  }, [open]);
  // What was asked last stays at the top, with its answer under it.
  useEffect(() => {
    const list = log.current;
    const last = [
      ...(list?.querySelectorAll<HTMLElement>("[data-turn]") ?? []),
    ].at(-1);
    if (list && last) list.scrollTop = last.offsetTop - 16;
  }, [turns.length, waiting, open]);
  // The button that was pressed may be gone after an answer.
  useEffect(() => {
    if (waiting === undefined && dialog.current?.open)
      if (document.activeElement === document.body) field.current?.focus();
  }, [waiting]);

  async function ask(question: string) {
    if (!question || waiting !== undefined) return field.current?.focus();
    setWaiting(question);
    setError("");
    const earlier = turns
      .flatMap((turn): EarlierMessage[] => [
        { from: "customer", text: turn.question.slice(0, mostOfEarlier) },
        { from: "assistant", text: said(turn).slice(0, mostOfEarlier) },
      ])
      .slice(-mostEarlier);
    const booking = place?.booking ?? null;
    try {
      const reply = await mutate<AssistantAnswer>(
        place ? `/api/events/${place.slug}/assistant` : "/api/assistant",
        { question, earlier, booking },
      );
      if (reply.code === "UNAUTHENTICATED") setExpired(true);
      else if (reply.error) setError(reply.error);
      else {
        addTurn({
          question,
          answer: reply.answer ?? null,
          sources: reply.sources ?? [],
          suggestion: reply.suggestion ?? "none",
          events: reply.events,
          about: place?.title ?? null,
          booking,
        });
        // A question from a button leaves what is typed alone.
        if (field.current?.value.trim() === question) field.current.value = "";
      }
    } catch {
      setError("I cannot be reached right now. Check your connection.");
    }
    setWaiting(undefined);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="assistant-title"
      onClose={onClose}
      onKeyDown={(event) => {
        // In front of the whole page the browser does this itself.
        if (event.key !== "Escape" || dialog.current!.matches(":modal")) return;
        event.preventDefault();
        dialog.current!.close();
      }}
      onClick={(event) => {
        // A link leads to the page behind it.
        if (
          (event.target as Element).closest("a") &&
          dialog.current!.matches(":modal")
        )
          dialog.current!.close();
      }}
      className="fixed inset-0 z-40 m-0 h-dvh max-h-none w-full max-w-none flex-col bg-popover text-popover-foreground open:flex sm:top-auto sm:right-4 sm:bottom-4 sm:left-auto sm:h-[min(40rem,calc(100dvh-6rem))] sm:w-[25rem] sm:rounded-xl sm:border sm:border-input sm:shadow-overlay print:hidden"
    >
      <header className="flex items-center gap-2 border-b py-2 pr-2 pl-4">
        <div className="mr-auto min-w-0">
          <h2 id="assistant-title" className="text-xl">
            TixWix assistant
          </h2>
          {place && (
            <p className="subtle truncate">
              About {place.booking && "your booking for "}
              <span lang={textLang(place.title)}>{place.title}</span>
            </p>
          )}
        </div>
        {turns.length > 0 && known && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={waiting !== undefined}
            onClick={() => {
              forgetChat();
              setError("");
              field.current?.focus();
            }}
          >
            New chat
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close the chat"
          onClick={() => dialog.current!.close()}
        >
          <Cross2Icon aria-hidden />
        </Button>
      </header>
      <div
        ref={log}
        role="log"
        aria-label="Conversation"
        tabIndex={0}
        className="relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 -outline-offset-2"
      >
        <Answered>
          <p>{greeting}</p>
        </Answered>
        {known &&
          turns.map((turn, index) => (
            <div key={index} data-turn className="space-y-4">
              {turn.about && turn.about !== turns[index - 1]?.about && (
                <p className="subtle text-center">
                  About <span lang={textLang(turn.about)}>{turn.about}</span>
                </p>
              )}
              <Asked>{turn.question}</Asked>
              <Answer turn={turn} here={place} />
            </div>
          ))}
        {waiting !== undefined && (
          <div data-turn>
            <Asked>{waiting}</Asked>
          </div>
        )}
        {/* The page of a booking puts its refund and complaint here. */}
        {known && turns.length > 0 && (
          <div ref={setChatSlot} hidden={waiting !== undefined} />
        )}
        {known && !turns.length && waiting === undefined && (
          <div className="flex flex-wrap gap-2">
            {beginnings(place).map((question) => (
              <Button
                key={question}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void ask(question)}
              >
                {question}
              </Button>
            ))}
          </div>
        )}
        <p role="status" className="subtle">
          {waiting !== undefined && "The assistant is typing…"}
        </p>
        {error && (
          <Notice tone="danger" role="alert">
            Sorry sir. {error}
          </Notice>
        )}
      </div>
      <div className="space-y-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {known ? (
          <form
            noValidate
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              void ask(field.current!.value.trim());
            }}
            className="flex items-end gap-2"
          >
            <Label htmlFor="assistant-question" className="sr-only">
              Your question
            </Label>
            <Textarea
              ref={field}
              id="assistant-question"
              rows={1}
              dir="auto"
              maxLength={mostQuestion}
              placeholder="Write your question"
              aria-describedby="assistant-note"
              className="max-h-32 min-h-11 flex-1 resize-none"
              onKeyDown={(event) => {
                // Enter also ends a word on a Bangla keyboard.
                if (
                  event.key !== "Enter" ||
                  event.shiftKey ||
                  event.nativeEvent.isComposing
                )
                  return;
                event.preventDefault();
                event.currentTarget.form!.requestSubmit();
              }}
            />
            <Button
              size="icon"
              aria-label="Send"
              aria-disabled={waiting !== undefined}
            >
              <PaperPlaneIcon aria-hidden />
            </Button>
          </form>
        ) : (
          <p>
            To ask a question, please{" "}
            <Link
              href={withReturn("/login", `${pathname}#assistant`)}
              className="text-link"
            >
              sign in
            </Link>
            . You come back to this page.
          </p>
        )}
        <p id="assistant-note" className="text-xs text-muted-foreground">
          An AI answers, and it can be wrong. Do not type personal details.
        </p>
      </div>
    </dialog>
  );
}
