import { Stepper } from "@/components/ui/stepper";
import { dhakaDay, dhakaTime } from "@/lib/events";
import type { RefundRecord } from "@/lib/post-purchase";

export const moment = (at: string | null) =>
  at && `${dhakaDay(at)}, ${dhakaTime(at)}`;

/** Where a refund is, with the times. A result that is not known yet is still
    being processed for the buyer. */
export function RefundSteps({
  refund,
}: {
  refund: Pick<RefundRecord, "state" | "created_at" | "history">;
}) {
  const at = (state: RefundRecord["state"]) =>
    refund.history.find((entry) => entry.state === state)?.created_at ?? null;
  const failed = refund.state === "failed";
  const over = failed || refund.state === "succeeded";
  return (
    <Stepper
      label="Refund steps"
      steps={["Requested", "Processing", failed ? "Not refunded" : "Refunded"]}
      times={[
        moment(refund.created_at),
        moment(at("processing")),
        moment(at(failed ? "failed" : "succeeded")),
      ]}
      current={over ? 3 : 1}
      failed={failed}
      className="mt-1 max-w-2xl"
    />
  );
}
