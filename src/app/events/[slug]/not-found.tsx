import Link from "next/link";
import { CalendarIcon } from "@radix-ui/react-icons";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
export default function UnavailableEvent() {
  return (
    <div className="page">
      <EmptyState
        heading="h1"
        icon={<CalendarIcon />}
        title="Event unavailable"
        description="This event is not published right now. The organizer may be updating it."
      >
        <Link href="/events" className={buttonVariants()}>
          Back to events
        </Link>
      </EmptyState>
    </div>
  );
}
