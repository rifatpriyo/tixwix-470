import Link from "next/link";

/** "Previous page" and "Next page" under a list, or nothing when it fits. */
export function Pages({
  label,
  page,
  more,
  href,
  children,
}: {
  label: string;
  page: number;
  more: boolean;
  href: (page: number) => string;
  /** For example how many there are. */
  children?: React.ReactNode;
}) {
  if (page === 1 && !more && !children) return null;
  const link = "text-link inline-flex min-h-11 items-center";
  return (
    <nav
      aria-label={label}
      className="mt-5 flex flex-wrap items-center gap-x-6 text-sm"
    >
      {page > 1 && (
        <Link className={link} href={href(page - 1)}>
          Previous page
        </Link>
      )}
      {children && <span className="text-muted-foreground">{children}</span>}
      {more && (
        <Link className={link} href={href(page + 1)}>
          Next page
        </Link>
      )}
    </nav>
  );
}
