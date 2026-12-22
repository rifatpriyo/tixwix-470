import { cn } from "@/lib/utils";

/** A ticket stub with a lit doorway torn into it. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 font-display text-[1.75rem] leading-none font-extrabold",
        className,
      )}
      style={{ fontStretch: "80%" }}
    >
      <svg viewBox="0 0 32 32" aria-hidden className="size-8 shrink-0">
        <path
          className="fill-primary"
          d="M5 6h22a2 2 0 0 1 2 2v4.5a3.5 3.5 0 0 0 0 7V24a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4.5a3.5 3.5 0 0 0 0-7V8a2 2 0 0 1 2-2Z"
        />
        <path
          className="fill-primary-foreground"
          d="M9 11h14v3.3h-5.2V22h-3.6v-7.7H9z"
        />
      </svg>
      <span className="pt-1">TixWix</span>
    </span>
  );
}
