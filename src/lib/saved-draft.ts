import { z } from "zod";
import type { DraftValues } from "@/lib/event-draft";
import { planSchema, type HallPlan } from "@/lib/seating";

/** What this browser tab remembers of an event that is being edited, for after a
    reload or the Back button. Storage may be switched off: reading then answers
    null and writing does nothing. */
const schema = z.object({
  /** The saved version these changes were made to. */
  version: z.number().nullable(),
  values: z.record(
    z.string(),
    z.union([z.string(), z.array(z.record(z.string(), z.string()))]),
  ),
  poster: z.string().nullable(),
});
export type SavedDraft = {
  version: number | null;
  values: DraftValues;
  poster: string | null;
};
const key = (owner: string, event?: string) =>
  `event-draft:${owner}:${event ?? "new"}`;
/** A hall is saved apart from the event's details, and is kept apart too. */
const hall = z.object({
  /** `planKey` of the saved hall that these changes were made to. */
  base: z.string(),
  plan: planSchema,
});
export type SavedHall = { base: string; plan: HallPlan };
const hallKey = (owner: string, event: string) =>
  `event-seating:${owner}:${event}`;

function read<T>(from: string, shape: z.ZodType<T>): T | null {
  try {
    const stored = sessionStorage.getItem(from);
    const parsed = shape.safeParse(JSON.parse(stored ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
function write(to: string, value: unknown) {
  try {
    if (value) sessionStorage.setItem(to, JSON.stringify(value));
    else sessionStorage.removeItem(to);
  } catch {
    /* The editor still works without it. */
  }
}
export const readDraft = (owner: string, event?: string) =>
  read(key(owner, event), schema) as SavedDraft | null;
export const saveDraft = (
  owner: string,
  event: string | undefined,
  draft: SavedDraft | null,
) => write(key(owner, event), draft);
export const readHall = (owner: string, event: string): SavedHall | null =>
  read(hallKey(owner, event), hall);
export const saveHall = (
  owner: string,
  event: string,
  changes: SavedHall | null,
) => write(hallKey(owner, event), changes);
