"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Decided, DecisionBar } from "@/components/decision";
import { Field } from "@/components/field";
import type { QueueItem } from "@/components/review-queue";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { mutate, type ApiResult } from "@/lib/client-api";

type Decision = "approved" | "rejected";

export function ReviewForm({
  id,
  pending,
  next,
}: {
  id: string;
  /** False once somebody has decided. */
  pending: boolean;
  next: QueueItem | null;
}) {
  const [decision, setDecision] = useState<Decision>("approved");
  const [busy, setBusy] = useState(false);
  const [decided, setDecided] = useState<Decision | null>(null);
  const [result, setResult] = useState<ApiResult>({});
  const locked = useRef(false);
  const router = useRouter();
  const approve = decision === "approved";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (!approve && !String(data.feedback).trim()) {
      setResult({ fields: { feedback: ["Say what has to change."] } });
      form.querySelector("textarea")?.focus();
      return;
    }
    locked.current = true;
    setBusy(true);
    setResult({});
    try {
      const response = await mutate(
        `/api/admin/host-applications/${id}/review`,
        data,
      );
      if (response.error) setResult(response);
      else {
        setDecided(decision);
        router.refresh();
      }
    } catch {
      setResult({
        error: "Could not reach TixWix. Reload to see whether it was saved.",
      });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const done = { href: "/admin/host-applications", label: "Back to the list" };
  if (decided)
    return (
      <DecisionBar label="Decision">
        <Decided
          title={
            decided === "approved"
              ? "Approved. They can create events now."
              : "Sent back with your feedback."
          }
          next={next}
          done={done}
        />
      </DecisionBar>
    );
  if (!pending) return null;
  return (
    <DecisionBar label="Decision">
      <form onSubmit={submit} noValidate aria-busy={busy} className="space-y-3">
        <fieldset disabled={busy}>
          <legend className="sr-only">Review decision</legend>
          <div className="flex flex-wrap gap-x-6">
            {(
              [
                ["approved", "Approve host access"],
                ["rejected", "Request changes"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium"
              >
                <Checkbox
                  type="radio"
                  name="decision"
                  value={value}
                  checked={decision === value}
                  onChange={() => {
                    setDecision(value);
                    setResult({});
                  }}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid items-end gap-x-6 gap-y-3 @3xl:grid-cols-[minmax(0,1fr)_auto]">
          <Field
            name="feedback"
            label={approve ? "Feedback (optional)" : "Explanation (required)"}
            multiline
            rows={2}
            required={!approve}
            maxLength={2000}
            hint={
              approve
                ? "The applicant reads it. Approval cannot be undone on this screen."
                : "The applicant reads it and can send a corrected application."
            }
            error={result.fields?.feedback}
          />
          <Button type="submit" disabled={busy} className="@3xl:mb-7">
            {busy
              ? "Saving…"
              : approve
                ? "Approve application"
                : "Reject with feedback"}
          </Button>
        </div>
        {result.error && (
          <p role="alert" className="text-sm text-destructive">
            {result.error}
          </p>
        )}
      </form>
    </DecisionBar>
  );
}
