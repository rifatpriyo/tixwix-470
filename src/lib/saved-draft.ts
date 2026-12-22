import { z } from "zod";
import type { DraftValues } from "@/lib/event-draft";

/** What this browser tab remembers of an event that is being edited, for after a
    reload or the Back button. Storage may be switched off: reading then answers
    null and writing does nothing. */
const schema = z.object({
  /** The saved version these changes were made to. */
  version: z.number().nullable(),
  values: z.record(z.string(), z.string()),
  poster: z.string().nullable(),
});
export type SavedDraft = {
  version: number | null;
  values: DraftValues;
  poster: string | null;
};
const key = (owner: string, event?: string) =>
  `event-draft:${owner}:${event ?? "new"}`;

export function readDraft(owner: string, event?: string): SavedDraft | null {
  try {
    const stored = sessionStorage.getItem(key(owner, event));
    const parsed = schema.safeParse(JSON.parse(stored ?? "null"));
    return parsed.success ? (parsed.data as SavedDraft) : null;
  } catch {
    return null;
  }
}
export function saveDraft(
  owner: string,
  event: string | undefined,
  draft: SavedDraft | null,
) {
  try {
    if (draft) sessionStorage.setItem(key(owner, event), JSON.stringify(draft));
    else sessionStorage.removeItem(key(owner, event));
  } catch {
    /* The editor still works without it. */
  }
}
