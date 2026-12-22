"use client";

import { ExclamationTriangleIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** Keeps the menu in place, so that the other pages stay within reach. */
export default function WorkspaceError({ retry }: { retry: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        heading="h1"
        icon={<ExclamationTriangleIcon />}
        title="We couldn’t load this page"
        description="The service may be busy or your connection may have dropped. Nothing you saved has changed."
      >
        <Button onClick={() => retry()}>Try again</Button>
      </EmptyState>
    </div>
  );
}
