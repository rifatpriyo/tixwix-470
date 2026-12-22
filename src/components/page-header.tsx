import Link from "next/link";
import { cn } from "@/lib/utils";

/** The top of a workspace page: what it is, and its main action. */
export function PageHeader({
  title,
  lang,
  badge,
  back,
  actions,
  className,
  children,
}: {
  title: string;
  lang?: string;
  badge?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  className?: string;
  /** One or two sentences, when the title does not say enough. */
  children?: React.ReactNode;
}) {
  return (
    <header className={cn("mb-8", className)}>
      {back && (
        <Link
          href={back.href}
          className="text-link mb-1 inline-flex min-h-9 items-center text-sm"
        >
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <h1
            lang={lang}
            className="page-title min-w-0 text-3xl break-words sm:text-4xl"
          >
            {title}
          </h1>
          {badge}
        </div>
        {actions}
      </div>
      {children && (
        <div className="mt-2 max-w-2xl text-muted-foreground">{children}</div>
      )}
    </header>
  );
}
