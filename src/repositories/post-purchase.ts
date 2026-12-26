import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import type { EmailFailure } from "@/lib/post-purchase";
import { checkoutResult } from "@/repositories/checkout";

type Functions = Database["public"]["Functions"];
type Operation =
  | "booking_care"
  | "request_legacy_review"
  | "review_legacy_refund"
  | "request_refund"
  | "playable_refund"
  | "record_refund_callback"
  | "resolve_refund"
  | "accept_reschedule"
  | "event_operations"
  | "save_refund_policy"
  | "change_schedule"
  | "list_waitlist"
  | "join_waitlist"
  | "respond_to_waitlist"
  | "notification_inbox"
  | "read_notification"
  | "post_purchase_review";

export class PostPurchaseRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async run<Name extends Operation>(
    name: Name,
    args: Functions[Name]["Args"],
  ): Promise<Functions[Name]["Returns"]> {
    const response = await this.db.rpc(name, args);
    return checkoutResult({
      data: response.data as Functions[Name]["Returns"] | null,
      error: response.error,
    });
  }
  /** Whether notices also go out by email: not before
      20270102090000_notice_emails.sql, which PostgREST answers with PGRST202. */
  async sendsEmails(): Promise<boolean> {
    return !(await this.db.rpc("notice_emails_ready")).error;
  }
  /** Emails that were given up, or null on a database without them. */
  async emailFailures(page: number): Promise<EmailFailure[] | null> {
    const answer = await this.db.rpc("notice_email_failures", { p_page: page });
    return answer.error?.code === "PGRST202" ? null : checkoutResult(answer);
  }
  /** What these bookings of the visitor are for. Row security leaves out
      everyone else's. */
  async bookedEvents(ids: string[]) {
    const { data, error } = await this.db
      .from("bookings")
      .select("id,confirmed_event_title")
      .in("id", ids);
    return checkoutResult({ data, error });
  }
}
