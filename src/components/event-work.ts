import { createContext } from "react";
import type { EventStatus } from "@/lib/events";

/** What the two editors on an event's page share. Each saves on its own and
    raises the event's version, and the other needs the new one to save. */
export const EventWork = createContext<{
  /** The newest version this page knows, which may be ahead of the server's
      last answer for the whole page. */
  version: number;
  status: EventStatus;
  /** Fetches the page again. Until it is here, nothing else can be saved. */
  refresh: () => void;
  refreshing: boolean;
} | null>(null);
