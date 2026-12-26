import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ContinueComplaintInput,
  DecideComplaintInput,
  OpenComplaintInput,
} from "@/lib/complaint-schemas";
import type {
  AdminComplaint,
  BuyerComplaint,
  ComplaintList,
  HostComplaint,
} from "@/lib/complaints";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type { MyPoints } from "@/lib/points";
import type { Reservation } from "@/lib/reservations";
import { checkoutResult } from "@/repositories/checkout";

type Answer<T> = {
  data: T | null;
  error: { code: string; message: string } | null;
};
/** The database does not have 20261231090000_complaints_and_points.sql yet. */
const missing = ({ error }: Answer<unknown>) => error?.code === "PGRST202";

function result<T>(answer: Answer<T>, what: "Complaints" | "Points"): T {
  if (missing(answer))
    throw new AppError(
      503,
      `${what} are not ready on this site yet.`,
      "AFTERCARE_UNAVAILABLE",
    );
  return checkoutResult(answer);
}

/** Complaints and points came together, so one of them answers for both. */
export class AftercareRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  /** Whether the database knows them. Null when it could not be asked. */
  async ready(): Promise<boolean | null> {
    const answer = await this.db.rpc("point_rules");
    return missing(answer) ? false : answer.error ? null : true;
  }
  async bookingComplaints(booking: string): Promise<BuyerComplaint[]> {
    return result(
      await this.db.rpc("booking_complaints", { p_booking: booking }),
      "Complaints",
    );
  }
  async openComplaint(
    booking: string,
    { topic, body }: OpenComplaintInput,
  ): Promise<BuyerComplaint> {
    return result(
      await this.db.rpc("open_complaint", {
        p_booking: booking,
        p_topic: topic,
        p_words: body,
      }),
      "Complaints",
    );
  }
  async continueComplaint(
    id: string,
    input: ContinueComplaintInput,
  ): Promise<BuyerComplaint> {
    return result(
      await this.db.rpc("continue_complaint", {
        p_id: id,
        p_action: input.action,
        p_words: input.action === "reply" ? input.body : null,
      }),
      "Complaints",
    );
  }
  async hostComplaints(page: number): Promise<HostComplaint[]> {
    return result(
      await this.db.rpc("host_complaints", { p_page: page }),
      "Complaints",
    );
  }
  async answerComplaint(id: string, body: string): Promise<HostComplaint> {
    return result(
      await this.db.rpc("answer_complaint", { p_id: id, p_words: body }),
      "Complaints",
    );
  }
  async complaintQueue(
    list: ComplaintList,
    page: number,
  ): Promise<AdminComplaint[]> {
    return result(
      await this.db.rpc("complaint_queue", { p_list: list, p_page: page }),
      "Complaints",
    );
  }
  async decideComplaint(
    id: string,
    { outcome, note }: DecideComplaintInput,
  ): Promise<AdminComplaint> {
    return result(
      await this.db.rpc("decide_complaint", {
        p_id: id,
        p_outcome: outcome,
        p_note: note,
      }),
      "Complaints",
    );
  }
  async applyPoints(booking: string, points: number): Promise<Reservation> {
    return result(
      await this.db.rpc("apply_checkout_points", {
        p_id: booking,
        p_points: points,
      }),
      "Points",
    );
  }
  async myPoints(page: number): Promise<MyPoints> {
    return result(await this.db.rpc("my_points", { p_page: page }), "Points");
  }
}
