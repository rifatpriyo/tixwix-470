import "server-only";
import type { Viewer } from "@/lib/domain";
import type {
  DecisionInput,
  RatingInput,
  ReportInput,
} from "@/lib/rating-schemas";
import type { CaseList } from "@/lib/ratings";
import { RatingRepository } from "@/repositories/ratings";
import { requireRole } from "@/services/authorization";
import { publicEvents } from "@/services/events";

/** What everybody can read about an event, asked for with the visitor's key and
    never as the person who is signed in. */
export const publicRatings = (event: string, page = 1) =>
  new RatingRepository(publicEvents().db).ofEvent(event, page);

/** The same for the address of an event. Null when there is no such event, or no
    reviews on this site. */
export async function publicRatingsOf(slug: string, page: number) {
  const event = await publicEvents().find(slug, true);
  return event && publicRatings(event.id, page);
}

export class RatingService {
  constructor(
    private readonly repository: RatingRepository,
    private readonly viewer: Viewer,
  ) {}

  visits(page: number) {
    requireRole(this.viewer, "customer");
    return this.repository.visits(page);
  }
  save(input: RatingInput) {
    requireRole(this.viewer, "customer");
    return this.repository.save(input);
  }
  /** Everybody who is signed in, also a host. */
  report(id: string, input: ReportInput) {
    return this.repository.report(id, input);
  }
  cases(list: CaseList, page: number) {
    requireRole(this.viewer, "admin");
    return this.repository.cases(list, page);
  }
  decide(id: string, input: DecisionInput) {
    requireRole(this.viewer, "admin");
    return this.repository.decide(id, input);
  }
}
