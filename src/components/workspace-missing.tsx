import Link from "next/link";
import { MagnifyingGlassIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function WorkspaceMissing() {
  return (
    <EmptyState
      heading="h1"
      icon={<MagnifyingGlassIcon />}
      title="This is not here"
      description="The link may be old, or it may belong to another account."
    >
      <Link href="/dashboard" className={buttonVariants()}>
        Go to my account
      </Link>
    </EmptyState>
  );
}
