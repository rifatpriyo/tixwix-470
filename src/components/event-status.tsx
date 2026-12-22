import { Badge } from "@/components/ui/badge";
import type { EventStatus } from "@/lib/events";

export const EventStatusBadge = ({ status }: { status: EventStatus }) => (
  <Badge
    variant={
      status === "published"
        ? "success"
        : status === "changes_requested"
          ? "warning"
          : "secondary"
    }
  >
    <span className="inline-block first-letter:uppercase">
      {status.replaceAll("_", " ")}
    </span>
  </Badge>
);
