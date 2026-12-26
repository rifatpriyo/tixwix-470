import Link from "next/link";
import { ClockIcon } from "@radix-ui/react-icons";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** Complaints and points on a database without the migration. */
export function AftercareNotReady({
  title,
  what,
  back,
}: {
  title: string;
  what: "Complaints" | "Points";
  back: { href: string; label: string };
}) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        icon={<ClockIcon />}
        title={`${what} are not ready on this site yet`}
        description="They need a change to the database that has not been made here. Bookings are not affected."
      >
        <Link
          href={back.href}
          className={buttonVariants({ variant: "outline" })}
        >
          {back.label}
        </Link>
      </EmptyState>
    </>
  );
}
