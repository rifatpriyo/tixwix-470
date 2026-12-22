"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Decided, DecisionBar } from "@/components/decision";
import { Field } from "@/components/field";
import type { QueueItem } from "@/components/review-queue";
import { Button } from "@/components/ui/button";

type Action = "request_changes" | "publish";
const outcomes: Record<Action, string> = {
  publish: "Published. It is on the public site.",
  request_changes: "Sent back with your feedback.",
};

export function EventReviewForm({
  id,
  version,
  pending,
  next,
}: {
  id: string;
  version: number;
  /** False once somebody has decided. */
  pending: boolean;
  next: QueueItem | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [decided, setDecided] = useState<Action | null>(null);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  if (decided)
    return (
      <DecisionBar label="Decision">
        <Decided
          title={outcomes[decided]}
          next={next}
          done={{ href: "/admin/events", label: "Back to all events" }}
        />
      </DecisionBar>
    );
  if (!pending) return null;
  return (
    <DecisionBar label="Decision">
      <form
        noValidate
        aria-busy={!!busy}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const feedback = String(new FormData(form).get("feedback") ?? "");
          const action = (event.nativeEvent as SubmitEvent).submitter?.dataset
            .action as Action;
          setMessage("");
          if (action === "request_changes" && !feedback.trim()) {
            setErrors({ feedback: ["Say what the host has to change."] });
            form.querySelector("textarea")?.focus();
            return;
          }
          setErrors({});
          setBusy(action);
          try {
            const response = await fetch(`/api/admin/events/${id}/review`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ version, action, feedback }),
            });
            const result = await response.json();
            if (response.ok) {
              setDecided(action);
              router.refresh();
            } else {
              setErrors(result.fields ?? {});
              setMessage(result.error ?? "The decision was not saved.");
            }
          } catch {
            setMessage(
              "Could not reach TixWix. Reload to see whether it was saved.",
            );
          } finally {
            setBusy(null);
          }
        }}
      >
        <fieldset
          disabled={!!busy}
          className="grid min-w-0 items-end gap-x-6 gap-y-3 @3xl:grid-cols-[minmax(0,1fr)_auto]"
        >
          <legend className="sr-only">Review decision</legend>
          <Field
            label="Feedback"
            name="feedback"
            multiline
            rows={2}
            maxLength={2000}
            error={errors.feedback}
            hint="The host reads it. Needed when you ask for changes."
          />
          <div className="flex gap-3 @3xl:flex-col">
            <Button
              type="submit"
              data-action="publish"
              className="flex-1 px-4 @3xl:flex-none"
            >
              {busy === "publish" ? "Publishing…" : "Approve and publish"}
            </Button>
            <Button
              type="submit"
              data-action="request_changes"
              variant="outline"
              className="flex-1 px-4 @3xl:flex-none"
            >
              {busy === "request_changes" ? "Sending…" : "Request changes"}
            </Button>
          </div>
        </fieldset>
        <p role="alert" className="mt-2 text-sm text-destructive empty:hidden">
          {message}
        </p>
      </form>
    </DecisionBar>
  );
}
