"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { described, FieldHelp } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { WrittenText } from "@/components/written-text";
import {
  mostEarlier,
  mostOfEarlier,
  mostQuestion,
  type AssistantAnswer,
  type EarlierMessage,
} from "@/lib/assistant";
import { mutate } from "@/lib/client-api";
import { textLang } from "@/lib/events";
import { withReturn } from "@/lib/return-path";

/** The header of the site says it. The event's page is the same for everybody,
    so there it is known only in the browser. */
const useSignedIn = () =>
  useSyncExternalStore(
    () => () => {},
    () => !!document.querySelector("[data-signed-in]"),
    () => null,
  );
const notCovered = "The information of this event does not cover that.";

type Turn = AssistantAnswer & { question: string };

/** Questions about one event. The conversation is kept in the page only. */
export function AssistantChat({
  slug,
  booking,
  actions,
}: {
  slug: string;
  /** The visitor's own booking, on its page. */
  booking?: string;
  /** What to offer under the last answer. Without it, the way to My tickets. */
  actions?: (turn: Turn) => React.ReactNode;
}) {
  const signedIn = useSignedIn() ?? !!booking;
  const pathname = usePathname();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [empty, setEmpty] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  // The button is switched off while it waits, so the focus is lost with it.
  useEffect(() => {
    if (!busy && (turns.length || error))
      if (document.activeElement === document.body)
        field.current?.focus({ preventScroll: true });
  }, [busy, turns, error]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = field.current!.value.trim();
    setEmpty(!question);
    if (!question) return field.current!.focus();
    if (busy) return;
    setBusy(true);
    setError("");
    const earlier = turns
      .flatMap((turn): EarlierMessage[] => [
        { from: "customer", text: turn.question.slice(0, mostOfEarlier) },
        {
          from: "assistant",
          text: (turn.answer ?? notCovered).slice(0, mostOfEarlier),
        },
      ])
      .slice(-mostEarlier);
    try {
      const { error, ...answer } = await mutate<AssistantAnswer>(
        `/api/events/${slug}/assistant`,
        { question, earlier, booking: booking ?? null },
      );
      if (error) setError(error);
      else {
        setTurns([...turns, { question, ...(answer as AssistantAnswer) }]);
        field.current!.value = "";
      }
    } catch {
      setError("The assistant is not available right now.");
    }
    setBusy(false);
  }

  const missing = empty ? ["Write a question."] : undefined;
  return (
    <section
      id="assistant"
      aria-labelledby="assistant-title"
      className="mt-12 max-w-3xl scroll-mt-24"
    >
      <h2 id="assistant-title" className="text-2xl">
        Ask the assistant
      </h2>
      <p className="subtle mt-1 max-w-prose">
        An AI (DeepSeek) answers from the information of this event
        {booking && " and of this booking"}. It can be wrong. Do not type
        personal details.
      </p>
      <noscript>
        <p className="mt-4">The assistant needs JavaScript.</p>
      </noscript>
      {!signedIn ? (
        <p className="needs-script mt-5">
          To ask a question,{" "}
          <Link
            href={withReturn("/login", `${pathname}#assistant`)}
            className="text-link"
          >
            sign in
          </Link>
          . You come back to this page.
        </p>
      ) : (
        <div className="needs-script mt-5 space-y-5">
          <div role="log" aria-label="Conversation" className="space-y-5">
            {turns.map((turn, index) => (
              <div key={index} className="space-y-3">
                <div className="border-l-2 border-input pl-4">
                  <p className="text-sm font-semibold">You</p>
                  <WrittenText>{turn.question}</WrittenText>
                </div>
                <div className="panel space-y-3">
                  <p className="text-sm font-semibold">Assistant</p>
                  {turn.answer ? (
                    <WrittenText>{turn.answer}</WrittenText>
                  ) : (
                    <p className="max-w-prose">
                      {notCovered} Ask in other words, or report a problem with
                      your booking to the organizer.
                    </p>
                  )}
                  {turn.sources.length > 0 && (
                    <div className="subtle">
                      <p>Based on:</p>
                      <ul className="list-disc pl-5">
                        {turn.sources.map((title, place) => (
                          <li
                            key={place}
                            lang={textLang(title)}
                            className="wrap-anywhere"
                          >
                            {title}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!actions &&
                    (turn.suggestion === "refund" ||
                      turn.suggestion === "complaint") && (
                      <p>
                        You can do this on the page of your booking:{" "}
                        <Link href="/dashboard/tickets" className="text-link">
                          My tickets
                        </Link>
                      </p>
                    )}
                </div>
              </div>
            ))}
          </div>
          {turns.length > 0 && actions?.(turns.at(-1)!)}
          <form noValidate method="post" onSubmit={ask} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="assistant-question">Your question</Label>
              <Textarea
                ref={field}
                id="assistant-question"
                rows={2}
                dir="auto"
                maxLength={mostQuestion}
                readOnly={busy}
                className="min-h-16"
                {...described("assistant-question", missing)}
              />
              <FieldHelp id="assistant-question" error={missing} />
            </div>
            {error && (
              <Notice tone="danger" role="alert">
                {error}
              </Notice>
            )}
            <div className="flex flex-wrap items-center gap-4">
              <Button disabled={busy}>Ask</Button>
              <p role="status" className="subtle">
                {busy && "The assistant is reading…"}
              </p>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
