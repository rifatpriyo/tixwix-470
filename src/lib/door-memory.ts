import { useSyncExternalStore } from "react";
import { z } from "zod";

/** What this device remembers of its work at the door: how it signals, and how
    many people it let into each session. Kept in the browser only, so a second
    door has its own. */
const schema = z.object({
  sound: z.boolean(),
  vibration: z.boolean(),
  counts: z.record(z.string(), z.object({ n: z.number(), at: z.number() })),
});
export type DoorMemory = z.infer<typeof schema>;

const key = "tixwix-door";
const fresh: DoorMemory = { sound: true, vibration: true, counts: {} };
/** Counts older than this are for doors that closed long ago. */
const keep = 7 * 86_400_000;
let current: DoorMemory | undefined;
const listeners = new Set<() => void>();

function read(): DoorMemory {
  if (current) return current;
  try {
    const parsed = schema.safeParse(
      JSON.parse(localStorage.getItem(key) ?? "null"),
    );
    current = parsed.success ? parsed.data : fresh;
  } catch {
    current = fresh;
  }
  return current;
}
function write(next: DoorMemory) {
  current = next;
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* Remembered until the page closes. */
  }
  listeners.forEach((tell) => tell());
}
function subscribe(tell: () => void) {
  // Another tab at the same door.
  const elsewhere = (event: StorageEvent) => {
    if (event.key !== key) return;
    current = undefined;
    tell();
  };
  listeners.add(tell);
  window.addEventListener("storage", elsewhere);
  return () => {
    listeners.delete(tell);
    window.removeEventListener("storage", elsewhere);
  };
}

export const useDoorMemory = () =>
  useSyncExternalStore(subscribe, read, () => fresh);
export const doorMemory = {
  read,
  set: (change: Partial<Pick<DoorMemory, "sound" | "vibration">>) =>
    write({ ...read(), ...change }),
  count(session: string, now: number) {
    const { counts, ...rest } = read();
    write({
      ...rest,
      counts: {
        ...Object.fromEntries(
          Object.entries(counts).filter(([, { at }]) => now - at < keep),
        ),
        [session]: { n: (counts[session]?.n ?? 0) + 1, at: now },
      },
    });
  },
};
