"use client";
import Link from "next/link";
import { ExclamationTriangleIcon } from "@radix-ui/react-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
// `retry` fetches the page again; `reset` would only redraw the same failure.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="page" role="alert">
      <EmptyState
        heading="h1"
        icon={<ExclamationTriangleIcon />}
        title="We couldn’t load this page"
        description="The service may be busy or your connection may have dropped. Nothing you booked has changed."
      >
        <Button onClick={() => retry()}>Try again</Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Go to the home page
        </Link>
      </EmptyState>
    </div>
  );
}
