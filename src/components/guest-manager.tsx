"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { Field } from "@/components/field";
import { ShareButton } from "@/components/share-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordTable } from "@/components/ui/record-table";
import { mutate, type ApiResult } from "@/lib/client-api";
import { dhakaDate, type EventDetail } from "@/lib/events";
import {
  mostInvited,
  type GuestList,
  type Invitation as Invited,
} from "@/lib/guests";

const states = {
  open: ["outline", "Waiting for a reply"],
  accepted: ["success", "Accepted"],
  declined: ["secondary", "Declined"],
  withdrawn: ["secondary", "Withdrawn"],
  expired: ["warning", "Expired"],
} as const;
const live = ({ state }: Invited) => state === "open" || state === "accepted";
const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

/** Who is invited to a private event, and a form to invite somebody. */
export function GuestManager({
  event,
  list,
}: {
  event: Pick<EventDetail, "id" | "slug" | "title" | "status">;
  list: GuestList;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const after = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState("");
  const [refreshing, refresh] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState<NonNullable<ApiResult["fields"]>>({});
  const locked = !!busy || refreshing;
  const left = Math.max(0, list.places - list.promised);

  // What was pressed is switched off until the answer is on the page, so the
  // focus is lost. Then it goes to what comes next.
  useEffect(() => {
    if (locked || !after.current) return;
    const invalid = form.current?.querySelector<HTMLElement>(
      "[aria-invalid=true]",
    );
    if (invalid || document.activeElement === document.body)
      (invalid ?? after.current).focus();
    after.current = null;
  }, [locked]);

  /** Answers whether it worked. */
  async function send(what: string, path: string, data: unknown) {
    setBusy(what);
    setMessage("");
    setError("");
    setWrong({});
    try {
      const result = await mutate<{ invitation: Invited }>(path, data);
      if (!result.invitation) {
        setWrong(result.fields ?? {});
        setError(result.error ?? "The request failed. Try again.");
      }
      refresh(() => router.refresh());
      return !!result.invitation;
    } catch {
      setError("Could not reach TixWix. Try again.");
      return false;
    } finally {
      setBusy("");
    }
  }
  async function invite(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault();
    const target = submitted.currentTarget;
    const data = new FormData(target);
    after.current = target.elements.namedItem("email") as HTMLInputElement;
    const email = String(data.get("email")).trim();
    const done = await send("invite", `/api/host/events/${event.id}/guests`, {
      email,
      ticket_limit: Number(data.get("ticket_limit")) || 0,
      reply_by: `${data.get("reply_by")}:00+06:00`,
    });
    if (!done) return;
    // The time to reply is often the same for the next guest.
    (target.elements.namedItem("email") as HTMLInputElement).value = "";
    setMessage(`Invited ${email}. Now send them the event’s link.`);
  }
  async function withdraw({ id, email }: Invited) {
    // The button will be gone.
    after.current = heading.current;
    const done = await send(id, `/api/host/invitations/${id}`, {
      action: "withdraw",
    });
    if (!done) return;
    setMessage(`Withdrew the invitation of ${email}.`);
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="link">
        <h2 id="link" className="text-2xl">
          Send your guests the link
        </h2>
        <p className="mt-1 mb-4 max-w-prose text-muted-foreground">
          TixWix does not email the people you invite, so send the event’s link
          yourself. It opens only for an account with an invited email address.
          {event.status !== "published" &&
            " It works once the event is approved and live."}
        </p>
        <ShareButton
          size="default"
          title={event.title}
          path={`/events/${event.slug}`}
          text="You are invited. Sign in to TixWix with the email address I invited, and accept."
        >
          Share event link
        </ShareButton>
      </section>
      <section aria-labelledby="invite" className="border-t pt-8">
        <h2 id="invite" className="text-2xl">
          Invite a guest
        </h2>
        <p className="subtle mt-1">
          {list.places
            ? `${list.promised} of ${places(list.places)} promised, ${left} left to give away. Places of invitations that are not accepted in time come back here.`
            : "Set the number of tickets under Details first."}
        </p>
        <form
          ref={form}
          noValidate
          className="mt-5 space-y-6"
          onSubmit={(submitted) => void invite(submitted)}
        >
          <fieldset
            disabled={locked}
            className="grid min-w-0 gap-5 @lg:grid-cols-2 @3xl:grid-cols-[1.4fr_0.8fr_1.2fr]"
          >
            <legend className="sr-only">Invitation</legend>
            <Field
              name="email"
              label="Email address"
              type="email"
              autoComplete="off"
              maxLength={254}
              required
              error={wrong.email}
              hint="The one of their TixWix account."
            />
            <Field
              name="ticket_limit"
              label="Ticket limit"
              type="number"
              inputMode="numeric"
              min={1}
              max={mostInvited}
              step={1}
              defaultValue={1}
              required
              error={wrong.ticket_limit}
              hint={`1 to ${mostInvited} tickets.`}
            />
            <Field
              name="reply_by"
              label="Reply by (Asia/Dhaka)"
              type="datetime-local"
              required
              error={wrong.reply_by}
              hint="Then the invitation expires."
            />
          </fieldset>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button disabled={locked}>
              {busy === "invite" ? "Inviting…" : "Invite guest"}
            </Button>
            <p
              role="status"
              className={
                error
                  ? "text-sm break-words text-destructive"
                  : "text-sm font-medium break-words"
              }
            >
              {error || message}
            </p>
          </div>
        </form>
      </section>
      <section aria-labelledby="guests" className="border-t pt-8">
        <h2
          id="guests"
          ref={heading}
          tabIndex={-1}
          className="mb-3 text-2xl outline-none"
        >
          Guests
        </h2>
        {list.guests.length ? (
          <RecordTable
            label="Guests"
            rows={list.guests}
            rowKey={({ id }) => id}
            columns={[
              {
                name: "Guest",
                cell: ({ email }) => (
                  <span className="font-medium wrap-anywhere">{email}</span>
                ),
              },
              {
                name: "Tickets",
                cell: ({ used, ticket_limit }) => (
                  <span className="tabular-nums">
                    {used} of {ticket_limit}
                  </span>
                ),
              },
              {
                name: "Reply",
                cell: ({ state }) => (
                  <Badge variant={states[state][0]}>{states[state][1]}</Badge>
                ),
              },
              {
                name: "When (Asia/Dhaka)",
                cell: ({ state, answered_at, reply_by }) => (
                  <span className="tabular-nums">
                    {answered_at && state !== "withdrawn"
                      ? dhakaDate(answered_at)
                      : `Reply by ${dhakaDate(reply_by)}`}
                  </span>
                ),
              },
              {
                name: "Change",
                quiet: true,
                end: true,
                cell: (guest) =>
                  live(guest) &&
                  (guest.used ? (
                    <span className="subtle">Has tickets</span>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="max-md:min-h-11"
                      disabled={locked}
                      aria-label={`Withdraw the invitation of ${guest.email}`}
                      onClick={() => void withdraw(guest)}
                    >
                      {busy === guest.id ? "Withdrawing…" : "Withdraw"}
                    </Button>
                  )),
              },
            ]}
          />
        ) : (
          <EmptyState
            className="py-8"
            heading="h3"
            title="Nobody is invited yet"
            description="Only guests who accept an invitation can buy tickets."
          />
        )}
      </section>
    </div>
  );
}
