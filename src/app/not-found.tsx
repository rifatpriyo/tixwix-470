import Link from "next/link";
import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
export default function NotFound() {
  return (
    <div className="page">
      <EmptyState
        heading="h1"
        icon={<MagnifyingGlassIcon />}
        title="Page not found"
        description="The link may be old, or the page may belong to another account."
      >
        <Link href="/events" className={buttonVariants()}>
          Explore events
        </Link>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Go to the home page
        </Link>
      </EmptyState>
    </div>
  );
}
