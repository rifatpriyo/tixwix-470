"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FieldHelp } from "@/components/field";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RecordTable } from "@/components/ui/record-table";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { dhakaDate, dhakaDay, dhakaTime } from "@/lib/events";
import {
  policyTerms,
  type EventOperations as Operations,
  type SessionOperation,
} from "@/lib/post-purchase";
import {
  eligibleSessions,
  scheduleEffects,
  shiftText,
  type ScheduleAction,
} from "@/lib/schedule-effects";
import { cn } from "@/lib/utils";

const when = (start: string, end: string | null) =>
  `${dhakaDay(start)}, ${dhakaTime(start)}${end ? ` to ${dhakaTime(end)}` : ""}`;
const moved = (time: string, shift: number) =>
  new Date(Date.parse(time) + shift).toISOString();

function SessionState({
  session,
  now,
}: {
  session: SessionOperation;
  now: number;
}) {
  const start = Date.parse(session.starts_at);
  const end = session.ends_at ? Date.parse(session.ends_at) : start;
  return session.canceled_at ? (
    <Badge variant="destructive">Canceled</Badge>
  ) : end <= now ? (
    <Badge variant="secondary">Over</Badge>
  ) : start <= now ? (
    <Badge variant="success">Running now</Badge>
  ) : (
    <Badge variant="outline">Planned</Badge>
  );
}

function ChangeForm({
  id,
  operations,
}: {
  id: string;
  operations: Operations;
}) {
  const { run, busy, error } = usePostPurchaseAction(
    `/api/host/events/${id}/operations`,
  );
  const name = useId();
  const [action, setAction] = useState<ScheduleAction>("cancel");
  const [scope, setScope] = useState("");
  const [reason, setReason] = useState("");
  const [start, setStart] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState("");
  const retry = useRef<{ signature: string; key: string }>(null);
  const review = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLParagraphElement>(null);
  const affected = eligibleSessions(
    operations.sessions,
    action,
    Date.parse(operations.server_now),
  );
  const chosen = affected.filter((s) => !scope || scope === s.id);
  const newStart = start ? `${start}:00+06:00` : null;
  const first = chosen.reduce<SessionOperation | null>(
    (best, s) =>
      !best || Date.parse(s.starts_at) < Date.parse(best.starts_at) ? s : best,
    null,
  );
  const shift =
    action === "reschedule" && newStart && first
      ? Date.parse(newStart) - Date.parse(first.starts_at)
      : NaN;
  const past =
    Number.isFinite(shift) &&
    Date.parse(newStart!) <= Date.parse(operations.server_now);
  const cancel = action === "cancel";

  useEffect(() => {
    if (confirming) review.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (done) outcome.current?.focus();
  }, [done]);

  function confirm() {
    const data = {
      action,
      session_id: scope || null,
      reason,
      new_start: cancel ? null : newStart,
      expected: Object.fromEntries(
        chosen.map(({ id, revision, starts_at, ends_at }) => [
          id,
          { revision, starts_at, ends_at },
        ]),
      ),
    };
    // The same request keeps its key, so that asking twice changes it once.
    const signature = JSON.stringify(data);
    if (retry.current?.signature !== signature)
      retry.current = { signature, key: crypto.randomUUID() };
    void run({ ...data, idempotency_key: retry.current.key }, () => {
      setConfirming(false);
      setReason("");
      setStart("");
      setScope("");
      setDone(
        cancel
          ? "Canceled. Customers can read your reason now."
          : "Rescheduled. Customers are asked to accept the new time.",
      );
      retry.current = null;
    });
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirming) confirm();
        else {
          setDone("");
          setConfirming(true);
        }
      }}
    >
      {done && (
        <p
          ref={outcome}
          role="status"
          tabIndex={-1}
          className="rounded-lg bg-success-soft p-4 text-sm font-medium text-success-soft-foreground outline-none"
        >
          {done}
        </p>
      )}
      <div className="grid items-start gap-x-10 gap-y-6 @3xl:grid-cols-2">
        <fieldset
          disabled={confirming || busy}
          className="grid min-w-0 gap-5 @lg:grid-cols-2"
        >
          <legend className="sr-only">The change</legend>
          <div className="space-y-2">
            <Label htmlFor={`${name}-action`}>Action</Label>
            <Select
              id={`${name}-action`}
              value={action}
              onChange={(event) => {
                setAction(
                  event.target.value === "reschedule" ? "reschedule" : "cancel",
                );
                setScope("");
              }}
            >
              <option value="cancel">Cancel</option>
              <option value="reschedule">Reschedule</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${name}-scope`}>Scope (Asia/Dhaka)</Label>
            <Select
              id={`${name}-scope`}
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <option value="">
                {affected.length === 1
                  ? "The only session"
                  : affected.length === 2
                    ? "Both sessions"
                    : `All ${affected.length} sessions`}
              </option>
              {affected.map((s) => (
                <option key={s.id} value={s.id}>
                  {when(s.starts_at, null)}
                </option>
              ))}
            </Select>
          </div>
          {!cancel && (
            <div className="space-y-2 @lg:col-span-2">
              <Label htmlFor={`${name}-start`}>
                {chosen.length > 1
                  ? "New start of the first session (Asia/Dhaka)"
                  : "New start (Asia/Dhaka)"}
              </Label>
              <Input
                id={`${name}-start`}
                type="datetime-local"
                value={start}
                onChange={(event) => setStart(event.target.value)}
                required
                aria-invalid={past}
                aria-describedby={`${name}-start-hint`}
              />
              <FieldHelp
                id={`${name}-start`}
                error={past ? ["Choose a time in the future."] : undefined}
                hint={
                  chosen.length > 1
                    ? "The other sessions move by the same amount."
                    : "The session keeps its length."
                }
              />
            </div>
          )}
          <div className="space-y-2 @lg:col-span-2">
            <Label htmlFor={`${name}-reason`}>
              Reason shown to affected customers
            </Label>
            <Textarea
              id={`${name}-reason`}
              required
              maxLength={1000}
              rows={4}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-describedby={`${name}-reason-hint`}
            />
            <FieldHelp
              id={`${name}-reason`}
              hint={`Ticket holders read this in a notification, under “${cancel ? "Session canceled" : "Session rescheduled"}” and the event’s name.`}
            />
          </div>
        </fieldset>
        <section
          aria-labelledby={`${name}-effects`}
          className={cn(
            "rounded-xl border p-5",
            confirming
              ? cancel
                ? "border-destructive bg-danger-soft text-danger-soft-foreground"
                : "border-input bg-warning-soft text-warning-soft-foreground"
              : "bg-card",
          )}
        >
          <h3
            id={`${name}-effects`}
            ref={review}
            tabIndex={-1}
            className="text-xl outline-none"
          >
            {confirming
              ? cancel
                ? "Cancel for these customers?"
                : "Move these customers?"
              : "What this does to customers"}
          </h3>
          {chosen.length ? (
            <>
              <ul
                aria-label="Affected sessions"
                className="mt-3 space-y-1 text-sm font-medium tabular-nums"
              >
                {chosen.map((s) => (
                  <li key={s.id}>
                    {when(s.starts_at, s.ends_at)}
                    {Number.isFinite(shift) && (
                      <>
                        <span aria-hidden> → </span>
                        <span className="sr-only"> moves to </span>
                        {when(
                          moved(s.starts_at, shift),
                          s.ends_at && moved(s.ends_at, shift),
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
              {Number.isFinite(shift) && (
                <p className="mt-1 text-sm">{shiftText(shift)}.</p>
              )}
              <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm">
                {scheduleEffects(action, chosen).map((effect) => (
                  <li key={effect}>{effect}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2 text-sm">
              {cancel
                ? "Every session is over or canceled already."
                : "Only sessions that have not started can move, and there are none."}
            </p>
          )}
          {confirming && (
            <figure className="mt-5 rounded-lg border bg-card p-4 text-card-foreground">
              <figcaption className="subtle mb-2">
                The notification they get
              </figcaption>
              <p className="font-semibold">
                {cancel ? "Session canceled" : "Session rescheduled"}
              </p>
              <p className="mt-1 text-sm whitespace-pre-wrap break-words">
                {reason.trim()}
              </p>
            </figure>
          )}
          {error && (
            <p role="alert" className="mt-4 text-sm font-medium">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              type="submit"
              variant={
                confirming ? (cancel ? "destructive" : "default") : "outline"
              }
              disabled={
                busy ||
                !chosen.length ||
                !reason.trim() ||
                (!cancel && (!Number.isFinite(shift) || !shift || past))
              }
            >
              {confirming
                ? cancel
                  ? "Confirm cancellation"
                  : "Confirm reschedule"
                : "Review change"}
            </Button>
            {confirming && (
              <Button
                type="button"
                variant="outline"
                className="border-current text-inherit"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                Go back
              </Button>
            )}
          </div>
        </section>
      </div>
    </form>
  );
}

function PolicyForm({
  id,
  policy,
}: {
  id: string;
  policy: Operations["policy"];
}) {
  const { run, busy, error } = usePostPurchaseAction(
    `/api/host/events/${id}/operations`,
  );
  const [hours, setHours] = useState(String(policy.cutoff_hours));
  const [percent, setPercent] = useState(String(policy.refund_percent));
  const whole = (value: string, max: number) =>
    /^\d+$/.test(value) && Number(value) <= max;
  const valid = whole(hours, 8760) && whole(percent, 100);
  const same =
    Number(hours) === policy.cutoff_hours &&
    Number(percent) === policy.refund_percent;
  return (
    <form
      className="grid items-start gap-x-10 gap-y-5 @3xl:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run({
          action: "policy",
          expected_policy: policy.id,
          cutoff_hours: Number(hours),
          refund_percent: Number(percent),
        });
      }}
    >
      <fieldset
        disabled={busy}
        className="grid min-w-0 gap-5 @lg:grid-cols-2 @lg:items-end"
      >
        <legend className="sr-only">Refund policy</legend>
        <div className="space-y-2">
          <Label htmlFor="cutoff">Cutoff before start (hours)</Label>
          <Input
            id="cutoff"
            type="number"
            inputMode="numeric"
            required
            min={0}
            max={8760}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="percent">Refund of net payment (%)</Label>
          <Input
            id="percent"
            type="number"
            inputMode="numeric"
            required
            min={0}
            max={100}
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
          />
        </div>
      </fieldset>
      <div className="space-y-4">
        <div className="text-sm">
          <p className="font-medium">
            {same
              ? policy.demo_default
                ? "In use now, the standard policy"
                : `In use now, version ${policy.version}`
              : "What customers will read at checkout"}
          </p>
          <p className="mt-1 text-muted-foreground">
            {valid
              ? policyTerms({
                  cutoff_hours: Number(hours),
                  refund_percent: Number(percent),
                })
              : "Enter whole numbers: up to 8,760 hours and up to 100 percent."}
          </p>
          <p className="mt-1 text-muted-foreground">
            People who have paid already keep the policy they accepted.
          </p>
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={busy || same || !valid}
        >
          Save new policy version
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

export function EventOperations({
  id,
  operations,
}: {
  id: string;
  operations: Operations;
}) {
  const now = Date.parse(operations.server_now);
  return (
    <div className="space-y-12">
      <section aria-labelledby="sessions">
        <h2 id="sessions" className="mb-3 text-2xl">
          Sessions
        </h2>
        {operations.sessions.length ? (
          <RecordTable
            label="Sessions"
            rows={operations.sessions}
            rowKey={(session) => session.id}
            columns={[
              {
                name: "When (Asia/Dhaka)",
                cell: (session) => (
                  <span className="font-medium tabular-nums">
                    {when(session.starts_at, session.ends_at)}
                  </span>
                ),
              },
              {
                name: "State",
                cell: (session) => <SessionState session={session} now={now} />,
              },
              {
                name: "Unused tickets",
                end: true,
                cell: (session) => session.unused,
              },
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            This event has no session yet. Add its times under Details.
          </p>
        )}
      </section>
      <section aria-labelledby="change" className="border-t pt-8">
        <h2 id="change" className="mb-5 text-2xl">
          Cancel or reschedule
        </h2>
        <ChangeForm id={id} operations={operations} />
      </section>
      <section aria-labelledby="policy" className="border-t pt-8">
        <h2 id="policy" className="mb-5 text-2xl">
          Refund policy for future purchases
        </h2>
        <PolicyForm
          key={operations.policy.id}
          id={id}
          policy={operations.policy}
        />
      </section>
      {operations.history.length > 0 && (
        <section aria-labelledby="schedule-history" className="border-t pt-8">
          <h2 id="schedule-history" className="mb-3 text-2xl">
            Schedule history
          </h2>
          <ol className="divide-y border-y text-sm">
            {operations.history.map((change) => (
              <li key={change.id} className="space-y-1 py-3">
                <p className="font-medium tabular-nums">
                  {change.action === "cancel" ? "Canceled" : "Rescheduled"}:{" "}
                  {when(change.old_start, change.old_end)}
                  {change.new_start && (
                    <>
                      <span aria-hidden> → </span>
                      <span className="sr-only"> to </span>
                      {when(change.new_start, change.new_end)}
                    </>
                  )}
                </p>
                <p className="whitespace-pre-wrap break-words">
                  {change.reason}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  {dhakaDate(change.created_at)} (Asia/Dhaka)
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
