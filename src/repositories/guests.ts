import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type { InvitationAnswer, InviteInput } from "@/lib/guest-schemas";
import type { GuestList, Invitation } from "@/lib/guests";
import { checkoutResult } from "@/repositories/checkout";

type Answer<T> = {
  data: T | null;
  error: { code: string; message: string } | null;
};
/** The database does not have 20261228090000_private_events.sql yet. */
const missing = ({ error }: Answer<unknown>) => error?.code === "PGRST202";

function result<T>(answer: Answer<T>): T {
  if (missing(answer))
    throw new AppError(
      503,
      "Private events are not ready on this site yet.",
      "GUESTS_UNAVAILABLE",
    );
  return checkoutResult(answer);
}

export class GuestRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async list(event: string, page: number): Promise<GuestList> {
    return result(
      await this.db.rpc("event_guests", { p_event: event, p_page: page }),
    );
  }
  async invite(event: string, input: InviteInput): Promise<Invitation> {
    return result(
      await this.db.rpc("invite_guest", {
        p_event: event,
        p_email: input.email,
        p_limit: input.ticket_limit,
        p_reply_by: input.reply_by,
      }),
    );
  }
  async withdraw(id: string): Promise<Invitation> {
    return result(await this.db.rpc("withdraw_invitation", { p_id: id }));
  }
  /** The visitor's own invitation, or null. A host or an administrator can see
      a private event without one. */
  async own(event: string): Promise<Invitation | null> {
    const answer = await this.db.rpc("my_invitation", { p_event: event });
    return answer.error ? result(answer) : answer.data;
  }
  async respond(id: string, action: InvitationAnswer): Promise<Invitation> {
    return result(
      await this.db.rpc("respond_to_invitation", {
        p_id: id,
        p_action: action,
      }),
    );
  }
}
