import Link from "next/link";
import { CameraIcon } from "@radix-ui/react-icons";
import { CheckInPanel } from "@/components/check-in-panel";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { AdmissionEvent } from "@/lib/checkout";

export function CheckInView({
  events,
  asked,
  now,
  host,
}: {
  events: AdmissionEvent[];
  /** The event that the link was about. */
  asked?: string;
  now: number;
  /** Administrators who do not host have no event to create. */
  host: boolean;
}) {
  return (
    <>
      <PageHeader title="Ticket check-in" />
      {events.length ? (
        <CheckInPanel events={events} defaultEvent={asked} now={now} />
      ) : (
        <EmptyState
          icon={<CameraIcon />}
          title="No event to check in for"
          description={
            host
              ? "Your events appear here once you have created one with a date."
              : "Events appear here once a host has created one with a date."
          }
        >
          {host && (
            <Link href="/host/events/new" className={buttonVariants()}>
              Create event
            </Link>
          )}
        </EmptyState>
      )}
    </>
  );
}
