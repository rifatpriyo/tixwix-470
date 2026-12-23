import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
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
