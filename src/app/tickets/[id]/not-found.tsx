import Link from "next/link";
import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function MissingTicket() {
  return (
    <div className="page">
      <EmptyState
        heading="h1"
        icon={<MagnifyingGlassIcon />}
        title="You do not have this ticket"
        description="You may have passed it on, or the link may belong to another account."
      >
        <Link href="/dashboard/tickets" className={buttonVariants()}>
          Go to my tickets
        </Link>
      </EmptyState>
    </div>
  );
}
