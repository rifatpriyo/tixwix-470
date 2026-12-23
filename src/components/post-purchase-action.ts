"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { mutate, type ApiResult } from "@/lib/client-api";

export function usePostPurchaseAction<Answer = object>(path: string) {
  const router = useRouter();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [error, setError] = useState("");
  const [fields, setFields] = useState<ApiResult["fields"]>();
  async function run(
    input: unknown,
    onSuccess?: (answer: Partial<Answer>) => void,
  ) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setFields(undefined);
    try {
      const response = await mutate<Answer>(path, input);
      if (response.error) {
        setFields(response.fields);
        setError(
          Object.values(response.fields ?? {}).flat()[0] ?? response.error,
        );
        return;
      }
      onSuccess?.(response);
      if (response.redirect) router.push(response.redirect);
    } catch {
      setError(
        "The request could not be completed. Check the current status and retry.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
      refresh(() => router.refresh());
    }
  }
  return {
    run,
    /** Until the page shows what came of it. */
    busy: busy || refreshing,
    /** Only until the answer is there. */
    sending: busy,
    error,
    fields,
  };
}
