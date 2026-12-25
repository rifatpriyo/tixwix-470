import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type {
  DecisionInput,
  RatingInput,
  ReportInput,
} from "@/lib/rating-schemas";
import type { CaseList, EventRatings, RatingCase, Visit } from "@/lib/ratings";
import { checkoutResult } from "@/repositories/checkout";

type Answer<T> = {
  data: T | null;
  error: { code: string; message: string } | null;
};
/** The database does not have 20261227090000_attendee_ratings.sql yet. */
const missing = ({ error }: Answer<unknown>) => error?.code === "PGRST202";

function result<T>(answer: Answer<T>): T {
  if (missing(answer))
    throw new AppError(
      503,
      "Reviews are not ready on this site yet.",
      "REVIEWS_UNAVAILABLE",
    );
  try {
    return checkoutResult(answer);
  } catch (error) {
    // The words there are about buying.
    if (error instanceof AppError && error.code === "DATABASE_UNAVAILABLE")
      throw new AppError(
        503,
        "Reviews are temporarily unavailable. Try again.",
        error.code,
      );
    throw error;
  }
}

export class RatingRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  /** Null on a database that knows no reviews. One review more than a page shows
      that there is a next page. */
  async ofEvent(event: string, page: number): Promise<EventRatings | null> {
    const answer = await this.db.rpc("event_ratings", {
      p_event: event,
      p_page: page,
    });
    return missing(answer) ? null : result(answer);
  }
  /** Null there too, so that a page can say it. */
  async visits(page: number): Promise<Visit[] | null> {
    const answer = await this.db.rpc("my_visits", { p_page: page });
    return missing(answer) ? null : result(answer);
  }
  async save({ event_id, stars, body }: RatingInput) {
    return result(
      await this.db.rpc("save_rating", {
        p_event: event_id,
        p_stars: stars,
        p_body: body,
      }),
    );
  }
  async report(id: string, { reason, note }: ReportInput) {
    return result(
      await this.db.rpc("report_rating", {
        p_id: id,
        p_reason: reason,
        p_note: note,
      }),
    );
  }
  async cases(list: CaseList, page: number): Promise<RatingCase[] | null> {
    const answer = await this.db.rpc("rating_queue", {
      p_list: list,
      p_page: page,
    });
    return missing(answer) ? null : result(answer);
  }
  async decide(id: string, { version, action, note }: DecisionInput) {
    return result(
      await this.db.rpc("decide_rating", {
        p_id: id,
        p_version: version,
        p_action: action,
        p_note: note,
      }),
    );
  }
}
