import { StarFilledIcon, StarIcon } from "@radix-ui/react-icons";
import { starCount } from "@/lib/ratings";
import { cn } from "@/lib/utils";

/** Stars that somebody gave, or an average: then the last one is cut where the
    number ends. */
export function Stars({
  value,
  label = `${starCount(value)} out of 5`,
  className,
}: {
  value: number;
  /** Null where the number stands beside them in words. */
  label?: string | null;
  className?: string;
}) {
  return (
    <span
      {...(label === null
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
      className={cn("inline-flex gap-0.5 [&_svg]:size-[1.1em]", className)}
    >
      {[1, 2, 3, 4, 5].map((place) => {
        const part = Math.max(0, Math.min(1, value - place + 1));
        return (
          <span key={place} className="relative">
            <StarIcon aria-hidden className="text-muted-foreground" />
            {part > 0 && (
              <span
                className="absolute inset-0 overflow-hidden"
                style={part < 1 ? { width: `${part * 100}%` } : undefined}
              >
                <StarFilledIcon aria-hidden className="max-w-none" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
