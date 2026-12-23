import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
const natural = new Intl.Collator("en", { numeric: true });
/** By label as people count: F9 comes before F10. */
export const byLabel = <T extends { label: string }>(list: T[]) =>
  [...list].sort((a, b) => natural.compare(a.label, b.label));
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
