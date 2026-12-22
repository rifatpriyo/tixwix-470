import "server-only";
import { hostGroups } from "@/lib/event-draft";
import type { EventDetail, EventStatus } from "@/lib/events";
import type { EventRepository } from "@/repositories/events";

export type HostGroup = {
  status: EventStatus;
  events: EventDetail[];
  total: number;
  /** The latest feedback, by event. */
  feedback: Record<string, string>;
};

/** A host's events by status: the first page of every group, or one page of the
    group that was asked for. */
export function hostHome(
  repository: Pick<EventRepository, "list" | "history">,
  hostId: string,
  only: EventStatus | null,
  page: number,
): Promise<HostGroup[]> {
  return Promise.all(
    hostGroups
      .filter(({ status }) => !only || status === only)
      .map(async ({ status }) => {
        const { events, total } = await repository.list(hostId, status, page);
        const feedback =
          status === "changes_requested"
            ? await Promise.all(
                events.map(async ({ id }) => [
                  id,
                  (await repository.history(id)).find((r) => r.feedback)
                    ?.feedback ?? "",
                ]),
              )
            : [];
        return {
          status,
          events,
          total,
          feedback: Object.fromEntries(feedback),
        };
      }),
  );
}
