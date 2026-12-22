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
    className="capitalize"
  >
    {status.replaceAll("_", " ")}
  </Badge>
);
