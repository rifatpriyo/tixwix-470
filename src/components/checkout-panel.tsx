"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { CheckCircledIcon } from "@radix-ui/react-icons";
import { HoldTimer } from "@/components/hold-timer";
import { amounts, OrderStub } from "@/components/order-stub";
import { firstMethod, PaymentMethods } from "@/components/payment-method";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { Stepper } from "@/components/ui/stepper";
import { StubCard } from "@/components/ui/stub-card";
import { listed } from "@/lib/best-seats";
import { reconciliationMessages } from "@/lib/checkout";
import { mutate } from "@/lib/client-api";
import {
  bdt,
  dhakaDay,
  dhakaTime,
  textLang,
  type EventLook,
} from "@/lib/events";
import { holdNotice } from "@/lib/hold";
import { methodInText, refusalOf } from "@/lib/payment-methods";
import { policyTerms } from "@/lib/post-purchase";
import { pointsText } from "@/lib/points";
import { amount } from "@/lib/reports";
import type { Reservation } from "@/lib/reservations";
import { saveRequest, saveSelection } from "@/lib/saved-selection";
import { testMode } from "@/lib/test-mode";
import { cn } from "@/lib/utils";

const headings = {
  pending: "Review and pay",
  expired: "Your hold has ended",
  canceled: "Reservation released",
  confirmed: "Your tickets are ready",
};

export function CheckoutPanel({
  booking,
  demo,
  event = null,
}: {
  booking: Reservation;
  /** Whether payments work here at all. */
  demo: boolean;
  /** Null when the event is no longer public. */
  event?: EventLook | null;
}) {
  const router = useRouter();
  const [acceptedPolicy, setAcceptedPolicy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState(firstMethod);
  const [paying, setPaying] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [message, setMessage] = useState("");
  const [promoError, setPromoError] = useState("");
  const [pointsError, setPointsError] = useState("");
  const holdDuration =
    Date.parse(booking.expires_at) - Date.parse(booking.server_now);
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.ceil(holdDuration / 1000)),
  );
  const [spoken, setSpoken] = useState("");
  const clock = useRef(remaining);
  const title = useRef<HTMLHeadingElement>(null);
  const news = useRef<HTMLDivElement & HTMLHeadingElement>(null);
  const pressed = useRef<Element>(null);
  const [firstState] = useState(booking.state);
  const retry = useRef<{
    version: number;
    policy: string;
    previous: string | null;
    key: string;
  }>(null);
  const path = `/api/reservations/${booking.id}`;
  const payment = booking.payment;
  const policy = booking.refund_policy;
  const activeAttempt = payment?.state === "pending";
  const pending = booking.state === "pending";
  // The clock on this page runs out a moment before the server says so.
  const state = pending && remaining === 0 ? "expired" : booking.state;
  const payable = state === "pending" && booking.checkout_open;
  const locked = busy || refreshing;
  const { total, discount } = amounts(booking);
  const { points } = booking;
  const paidNow = state === "confirmed" && firstState !== "confirmed";

  useEffect(() => {
    const reload = () => router.refresh();
    window.addEventListener("focus", reload);
    window.addEventListener("online", reload);
    const timer = pending ? window.setInterval(reload, 5000) : undefined;
    return () => {
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", reload);
      window.clearInterval(timer);
    };
  }, [pending, router]);

  useEffect(() => {
    if (!pending) return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      const next = Math.max(
        0,
        Math.ceil((holdDuration - (performance.now() - start)) / 1000),
      );
      const notice = holdNotice(clock.current, next);
      clock.current = next;
      if (notice) setSpoken(notice);
      setRemaining(next);
    }, 250);
    return () => window.clearInterval(timer);
  }, [holdDuration, pending]);

  // The event page must not ask again with the key of a finished reservation.
  // The seats themselves stay chosen there, unless they were bought.
  useEffect(() => {
    if (state === "pending") return;
    saveRequest(booking.event_id, null);
    saveSelection(
      booking.event_id,
      state === "confirmed"
        ? null
        : {
            session_id: booking.session_id,
            seat_ids: booking.items.flatMap((i) => i.seat_id ?? []),
            general_admission: booking.items
              .filter((i) => !i.seat_id)
              .map((i) => ({
                category_id: i.category_id,
                quantity: i.quantity,
              })),
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the items of a reservation never change.
  }, [booking.id, state]);

  // A button that was pressed is switched off while it works, and a step that is
  // over takes its buttons with it. Both lose the place of someone who uses the
  // keyboard or a screen reader, so put them back or take them to the news.
  const step = `${state} ${payment?.id ?? ""} ${payment?.state ?? ""}`;
  const lastStep = useRef(step);
  useEffect(() => {
    if (locked) return;
    const moved = lastStep.current !== step;
    const button = pressed.current;
    lastStep.current = step;
    pressed.current = null;
    const { activeElement } = document;
    if (activeElement && activeElement !== document.body) return;
    if (moved) (news.current ?? title.current)?.focus();
    else if (button instanceof HTMLElement && button.isConnected)
      button.focus({ preventScroll: true });
  }, [locked, step]);

  async function action(suffix: string, body: unknown) {
    pressed.current = document.activeElement;
    setBusy(true);
    setPaying(suffix.endsWith("/pay"));
    setMessage("");
    setPromoError("");
    setPointsError("");
    // What went wrong with a code or with points belongs beside them.
    const say =
      suffix === "/promo"
        ? setPromoError
        : suffix === "/points"
          ? setPointsError
          : setMessage;
    try {
      const result = await mutate(path + suffix, body);
      if (result.error)
        say(
          (result.fields?.code ?? result.fields?.points)?.[0] ?? result.error,
        );
      // A finished payment leads back to this same page. Refreshing it, not
      // loading it again, is what lets the ticket slide out.
      if (result.redirect && result.redirect !== window.location.pathname) {
        window.location.assign(result.redirect);
        return;
      }
    } catch {
      say(
        "The request could not be completed. Check the current status and retry.",
      );
    } finally {
      setBusy(false);
      refresh(() => router.refresh());
    }
  }

  function applyPromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    void action("/promo", { code });
  }

  function applyPoints(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const points = new FormData(event.currentTarget).get("points");
    void action("/points", { points: Number(points) });
  }

  function startPayment() {
    if (!policy || acceptedPolicy !== policy.id) return;
    const previous = payment?.id ?? null;
    if (
      !retry.current ||
      retry.current.version !== booking.quote_version ||
      retry.current.previous !== previous ||
      retry.current.policy !== policy.id
    )
      retry.current = {
        version: booking.quote_version,
        policy: policy.id,
        previous,
        key: crypto.randomUUID(),
      };
    setMethod(firstMethod);
    void action("/payment-attempts", {
      idempotency_key: retry.current.key,
      quote_version: booking.quote_version,
      refund_policy_id: policy.id,
    });
  }

  const seated = booking.items.some((item) => item.seat_id);
  const sameSeats =
    event && `/events/${event.slug}?session=${booking.session_id}#tickets`;
  const count = booking.items.reduce((sum, item) => sum + item.quantity, 0);
  const toPay = (
    <p className="flex items-baseline justify-between gap-4 font-semibold">
      <span>{state === "confirmed" ? "Paid" : "To pay"}</span>
      <span className="font-display text-2xl font-bold tabular-nums">
        {bdt(total)}
      </span>
    </p>
  );

  return (
    <>
      <h1
        ref={title}
        tabIndex={-1}
        className="page-title outline-none"
        aria-live="polite"
      >
        {booking.session_canceled && state !== "confirmed"
          ? "This session is canceled"
          : headings[state]}
      </h1>
      <Stepper
        label="Booking steps"
        steps={["Seats", "Review and pay", "Tickets"]}
        current={state === "confirmed" ? 2 : 1}
        className="mt-6 max-w-2xl"
      />
      {booking.session_canceled && (
        <Notice tone="danger" className="mt-6">
          <p className="font-semibold">The organizer canceled this session.</p>
          <p>
            {state === "confirmed"
              ? "You can get back the full amount you paid. Open your tickets to ask for it."
              : booking.reconciliation
                ? "You cannot pay for it any more."
                : "You cannot pay for it any more, and nothing was charged."}
          </p>
        </Notice>
      )}
      {booking.reconciliation && (
        <Notice tone="warning" className="mt-6">
          <p className="text-base font-semibold">Payment needs review</p>
          <p>
            {reconciliationMessages[booking.reconciliation.reason]} Someone has
            to check it, so please do not pay again. Give support this
            reference.
          </p>
          <p className="mt-2 font-mono text-xs break-all">
            {booking.reconciliation.reference}
          </p>
        </Notice>
      )}
      {state === "pending" && !booking.session_canceled && (
        <HoldTimer
          remaining={remaining}
          length={
            (Date.parse(booking.expires_at) - Date.parse(booking.created_at)) /
            1000
          }
          until={dhakaTime(booking.expires_at)}
          spoken={spoken}
          className="mt-6 max-lg:sticky max-lg:top-18 max-lg:z-20"
        />
      )}
      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12">
        <section
          aria-label="Reservation"
          // Above the ticket that slides out from under it.
          className="relative z-10 min-w-0 space-y-4"
        >
          <OrderStub
            booking={booking}
            event={event}
            short={state === "confirmed"}
            className={cn(
              state === "confirmed" && "stub-torn",
              paidNow && "stub-tearing",
            )}
          />
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
            <Badge variant={state === "confirmed" ? "success" : "secondary"}>
              Status: {state}
            </Badge>
            {state === "pending" && !booking.session_canceled && (
              <Button
                variant="outline"
                disabled={locked}
                onClick={() => void action("/release", {})}
              >
                Release reservation
              </Button>
            )}
          </div>
        </section>
        <section aria-label="Payment" className="min-w-0 space-y-6">
          {state === "confirmed" ? (
            <>
              <StubCard
                data-category={event?.category}
                className={cn(paidNow && "ticket-out")}
                tail={
                  <Link
                    className={buttonVariants({
                      size: "lg",
                      className: "w-full",
                    })}
                    href={`/checkout/${booking.id}/tickets`}
                  >
                    View and download tickets
                  </Link>
                }
              >
                <p className="font-semibold text-event">
                  {count === 1 ? "1 ticket" : `${count} tickets`}
                </p>
                <p
                  lang={textLang(booking.event_title)}
                  className="mt-1 font-display text-3xl leading-tight font-bold break-words [font-stretch:80%]"
                >
                  {listed(
                    booking.items.map(({ label, quantity }) =>
                      quantity > 1 ? `${quantity} × ${label}` : label,
                    ),
                  )}
                </p>
                <p className="mt-3 text-sm text-muted-foreground">
                  See you on {dhakaDay(booking.starts_at)} at{" "}
                  {dhakaTime(booking.starts_at)}
                  {booking.venue_name && <>, {booking.venue_name}</>}.
                </p>
              </StubCard>
              <div className="space-y-4">
                <p className="flex items-center gap-2 font-medium">
                  <CheckCircledIcon
                    aria-hidden
                    className="size-5 shrink-0 text-primary"
                  />
                  <span>Payment confirmed</span>
                </p>
                {toPay}
                <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                  <span className="text-muted-foreground">
                    Paid with {methodInText(payment?.method)}
                  </span>
                  <Link
                    className="text-link"
                    href={`/checkout/${booking.id}/receipt`}
                  >
                    View receipt
                  </Link>
                </p>
                <p className="subtle">{testMode.ticket}</p>
              </div>
            </>
          ) : state !== "pending" || booking.session_canceled ? (
            <>
              <p>
                {booking.session_canceled
                  ? "Look for another date of this event, or for something else."
                  : booking.reconciliation
                    ? "Your tickets are no longer held. Please wait for the answer before you book them again."
                    : state === "expired"
                      ? "Nobody paid for these tickets in time, so they are free for everyone again. Nothing was charged."
                      : "These tickets are free for everyone again. Nothing was charged."}
              </p>
              <div className="flex flex-wrap items-center gap-4">
                {event && booking.session_canceled ? (
                  <Link
                    href={`/events/${event.slug}`}
                    className={buttonVariants({ size: "lg" })}
                  >
                    See the event
                  </Link>
                ) : (
                  sameSeats &&
                  !booking.reconciliation && (
                    <Link
                      href={sameSeats}
                      className={buttonVariants({ size: "lg" })}
                    >
                      {seated
                        ? "Choose the same seats again"
                        : "Choose the same tickets again"}
                    </Link>
                  )
                )}
                <Link className="text-link" href="/events">
                  Find available tickets
                </Link>
              </div>
            </>
          ) : !payable ? (
            <Notice>
              <p className="font-medium">
                This reservation is closed for payment.
              </p>
              <p>
                If it is an offer from the waitlist, accept the offer first.{" "}
                <Link href="/dashboard/waitlist" className="underline">
                  My waitlist
                </Link>
              </p>
            </Notice>
          ) : (
            <>
              {payment?.state === "failed" && (
                <Notice
                  ref={news}
                  tabIndex={-1}
                  tone="danger"
                  className="outline-none"
                >
                  <p className="font-semibold">{refusalOf(payment.method)}</p>
                  <p>Nothing was charged, and your tickets are still held.</p>
                </Notice>
              )}
              {payment?.state === "expired" && (
                <Notice role="status">
                  The last payment was closed before it was finished. Nothing
                  was charged.
                </Notice>
              )}
              {!activeAttempt && (
                <form onSubmit={applyPromo} className="space-y-2">
                  <Label htmlFor="checkout-code">Promo code</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="checkout-code"
                      name="code"
                      className="min-w-0 flex-1 uppercase"
                      key={booking.promo_code}
                      defaultValue={booking.promo_code ?? ""}
                      aria-describedby="checkout-code-note"
                      aria-invalid={!!promoError || undefined}
                      autoCapitalize="characters"
                      autoComplete="off"
                      maxLength={32}
                      required
                      disabled={locked}
                    />
                    <Button variant="outline" disabled={locked}>
                      Apply
                    </Button>
                    {booking.promo_code && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="px-3"
                        disabled={locked}
                        onClick={() => void action("/promo", { code: null })}
                      >
                        Remove promo
                      </Button>
                    )}
                  </div>
                  <p
                    id="checkout-code-note"
                    role="status"
                    className={cn("text-sm", promoError && "text-destructive")}
                  >
                    {promoError ||
                      (booking.promo_code && discount > 0
                        ? `${booking.promo_code} takes ${bdt(discount)} off.`
                        : "")}
                  </p>
                </form>
              )}
              {!activeAttempt &&
                points &&
                (points.most > 0 || points.used > 0) && (
                  <form onSubmit={applyPoints} className="space-y-2">
                    <Label htmlFor="checkout-points">Points to use</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="checkout-points"
                        name="points"
                        type="number"
                        inputMode="numeric"
                        className="min-w-0 flex-1 tabular-nums"
                        key={points.used}
                        defaultValue={points.used || points.most}
                        min={1}
                        step={1}
                        aria-describedby="checkout-points-hint checkout-points-note"
                        aria-invalid={!!pointsError || undefined}
                        autoComplete="off"
                        required
                        disabled={locked}
                      />
                      <Button variant="outline" disabled={locked}>
                        Use points
                      </Button>
                      {points.used > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="px-3"
                          disabled={locked}
                          onClick={() => void action("/points", { points: 0 })}
                        >
                          Remove points
                        </Button>
                      )}
                    </div>
                    <p id="checkout-points-hint" className="subtle">
                      You can use up to {pointsText(points.most)} here. 1 point
                      is worth {bdt(points.value_minor)}. Points and a promo
                      code cannot be used together: one takes the place of the
                      other.
                    </p>
                    <p
                      id="checkout-points-note"
                      role="status"
                      className={cn(
                        "text-sm",
                        pointsError && "text-destructive",
                      )}
                    >
                      {pointsError ||
                        (points.used > 0
                          ? `${pointsText(points.used)} ${points.used === 1 ? "takes" : "take"} ${bdt(discount)} off.`
                          : "")}
                    </p>
                  </form>
                )}
              {policy && !activeAttempt && (
                <div className="space-y-2 border-t pt-6 text-sm first:border-0 first:pt-0">
                  <h2 className="text-xl">
                    {policy.demo_default
                      ? "Standard refund policy"
                      : `Refund policy · Version ${policy.version}`}
                  </h2>
                  <p>{policyTerms(policy)}</p>
                  <p>
                    Organizer cancellations and declined reschedules refund
                    unused tickets at their full paid amount.
                  </p>
                  {demo && (
                    <label className="mt-4 flex min-h-12 items-center gap-3 rounded-lg border border-input px-4 py-3 text-base has-checked:border-primary">
                      <Checkbox
                        checked={acceptedPolicy === policy.id}
                        onChange={(event) =>
                          setAcceptedPolicy(
                            event.target.checked ? policy.id : null,
                          )
                        }
                      />
                      <span>I accept the refund policy above.</span>
                    </label>
                  )}
                </div>
              )}
              <div
                className={cn(
                  "space-y-5",
                  !activeAttempt && "space-y-4 border-t pt-6",
                )}
              >
                {demo ? (
                  <>
                    {activeAttempt ? (
                      <>
                        <h2
                          ref={news}
                          tabIndex={-1}
                          className="text-2xl outline-none"
                        >
                          How do you want to pay?
                        </h2>
                        <PaymentMethods
                          value={method}
                          onChange={setMethod}
                          disabled={locked}
                        />
                        <Button
                          size="lg"
                          className="w-full tabular-nums"
                          disabled={locked}
                          onClick={() =>
                            void action(`/payment-attempts/${payment.id}/pay`, {
                              method,
                            })
                          }
                        >
                          {locked && paying
                            ? "Processing payment…"
                            : `Pay BDT\u00a0${amount(total)}`}
                        </Button>
                      </>
                    ) : (
                      <>
                        {toPay}
                        <Button
                          size="lg"
                          className="w-full"
                          disabled={
                            locked || !policy || acceptedPolicy !== policy.id
                          }
                          onClick={startPayment}
                        >
                          {payment?.state === "failed"
                            ? "Try another way to pay"
                            : "Continue to payment"}
                        </Button>
                        {policy && acceptedPolicy !== policy.id && (
                          <p className="subtle text-center">
                            Accept the refund policy to go on.
                          </p>
                        )}
                      </>
                    )}
                    <p className="subtle text-center">{testMode.payment}</p>
                  </>
                ) : (
                  <>
                    {toPay}
                    <Notice>
                      Payments are not available right now. Please try again
                      later.
                    </Notice>
                  </>
                )}
              </div>
            </>
          )}
          <p
            role="status"
            aria-live="polite"
            className={cn(
              "text-sm empty:hidden",
              message ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {message ||
              (busy
                ? paying
                  ? "Processing payment…"
                  : "Updating checkout…"
                : "")}
          </p>
        </section>
      </div>
    </>
  );
}
