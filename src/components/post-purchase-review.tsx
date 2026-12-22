"use client";

import { useId } from "react";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { bdt, dhakaDate, textLang } from "@/lib/events";
import type { RefundRecord, ReviewQueues } from "@/lib/post-purchase";

/** What is known on the left, what to record on the right. */
function ReviewCard({
  facts,
  submit,
  onSubmit,
  busy,
  error,
  children,
}: {
  facts: React.ReactNode;
  submit: string;
  onSubmit: (values: FormData) => void;
  busy: boolean;
  error: string;
  children: React.ReactNode;
}) {
  return (
    <Card asChild>
      <form
        className="grid gap-x-10 gap-y-6 p-5 sm:p-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(new FormData(event.currentTarget));
        }}
      >
        <div className="min-w-0 space-y-3 text-sm">{facts}</div>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <legend className="sr-only">Decision</legend>
          {children}
          <Button type="submit">{busy ? "Saving…" : submit}</Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
const Reference = ({ name, value }: { name: string; value: string }) => (
  <div>
    <dt className="text-muted-foreground">{name}</dt>
    <dd className="font-mono text-xs break-all">{value}</dd>
  </div>
);
function Row({
  label,
  children,
}: {
  label: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  );
}

export function OverallRefundReview({ refund }: { refund: RefundRecord }) {
  const { run, busy, error } = usePostPurchaseAction(
    "/api/admin/post-purchase",
  );
  return (
    <ReviewCard
      busy={busy}
      error={error}
      submit="Record reconciliation"
      onSubmit={(values) =>
        void run({
          action: "refund",
          refund_id: refund.id,
          outcome: values.get("outcome"),
          note: values.get("note"),
          provider_reference: values.get("reference"),
        })
      }
      facts={
        <>
          <h3 className="text-xl capitalize">
            {refund.state} · {bdt(refund.amount_minor)}
          </h3>
          <ol className="space-y-1">
            {refund.history.map((item) => (
              <li key={item.id} className="tabular-nums">
                <span className="capitalize">{item.state}</span>{" "}
                <span className="text-muted-foreground">
                  {dhakaDate(item.created_at)}
                </span>
                {item.provider_reference && (
                  <span className="block font-mono text-xs break-all text-muted-foreground">
                    {item.provider_reference}
                  </span>
                )}
              </li>
            ))}
          </ol>
          <dl className="space-y-2">
            <Reference name="Booking" value={refund.booking_id} />
            <Reference name="Refund" value={refund.id} />
          </dl>
        </>
      }
    >
      <Row label="Verified provider outcome">
        {(id) => (
          <Select id={id} name="outcome" required>
            <option value="">Choose outcome</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
          </Select>
        )}
      </Row>
      <Row label="Final provider reference (UUID)">
        {(id) => <Input id={id} name="reference" required />}
      </Row>
      <Row label="Review note">
        {(id) => (
          <Textarea id={id} name="note" rows={3} required maxLength={1000} />
        )}
      </Row>
    </ReviewCard>
  );
}

export function LegacyPolicyReview({
  review,
}: {
  review: ReviewQueues["legacy_reviews"][number];
}) {
  const { run, busy, error } = usePostPurchaseAction(
    "/api/admin/post-purchase",
  );
  return (
    <ReviewCard
      busy={busy}
      error={error}
      submit="Record policy review"
      onSubmit={(values) =>
        void run({
          action: "legacy",
          booking_id: review.booking_id,
          decision: values.get("decision"),
          cutoff_hours: Number(values.get("cutoff")),
          refund_percent: Number(values.get("percent")),
          note: values.get("note"),
        })
      }
      facts={
        <>
          <h3 lang={textLang(review.event_title)} className="text-xl">
            {review.event_title}
          </h3>
          <p className="font-medium tabular-nums">
            {review.amount_minor === null
              ? "Amount not known"
              : `Paid ${bdt(review.amount_minor)}`}
          </p>
          <p className="text-muted-foreground tabular-nums">
            Bought {dhakaDate(review.confirmed_at)}
            <br />
            Session then planned for {dhakaDate(
              review.confirmed_starts_at,
            )}{" "}
            (Asia/Dhaka)
          </p>
          <dl>
            <Reference name="Booking" value={review.booking_id} />
          </dl>
        </>
      }
    >
      <Row label="Decision">
        {(id) => (
          <Select id={id} name="decision" required>
            <option value="">Choose decision</option>
            <option value="approved">Approve reviewed policy</option>
            <option value="rejected">Reject review</option>
          </Select>
        )}
      </Row>
      <div className="grid gap-4 @lg:grid-cols-2">
        <Row label="Applicable cutoff (hours)">
          {(id) => (
            <Input
              id={id}
              name="cutoff"
              type="number"
              min={0}
              max={8760}
              required
              defaultValue={24}
            />
          )}
        </Row>
        <Row label="Applicable refund (%)">
          {(id) => (
            <Input
              id={id}
              name="percent"
              type="number"
              min={0}
              max={100}
              required
              defaultValue={100}
            />
          )}
        </Row>
      </div>
      <Row label="Basis for decision">
        {(id) => (
          <Textarea id={id} name="note" rows={3} required maxLength={1000} />
        )}
      </Row>
    </ReviewCard>
  );
}
