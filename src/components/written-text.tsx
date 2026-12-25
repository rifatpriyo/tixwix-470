import { textLang } from "@/lib/events";
import { cn } from "@/lib/utils";

/** What somebody wrote, as text: with its lines, in its own direction, and with
    a word of any length kept inside the page. */
export function WrittenText({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <p
      dir="auto"
      lang={textLang(children)}
      className={cn("max-w-prose whitespace-pre-wrap wrap-anywhere", className)}
    >
      {children}
    </p>
  );
}
