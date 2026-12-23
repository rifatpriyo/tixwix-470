import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type { ReceivedTickets, TransferAction } from "@/lib/transfers";
import { checkoutResult } from "@/repositories/checkout";

/** The database does not have 20261224090000_ticket_transfers.sql yet. */
const missing = (error: { code: string } | null) => error?.code === "PGRST202";
const notYet = () =>
  new AppError(
    503,
    "Tickets cannot be sent on this site yet.",
    "TRANSFERS_UNAVAILABLE",
  );

export class TransferRepository {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async offer(ticket: string, email: string) {
    const response = await this.db.rpc("offer_ticket", {
      p_ticket: ticket,
      p_email: email,
    });
    if (missing(response.error)) throw notYet();
    return checkoutResult(response);
  }
  async find(id: string) {
    const response = await this.db.rpc("ticket_transfer", { p_id: id });
    if (missing(response.error))
      throw new AppError(404, "This resource is unavailable.", "NOT_FOUND");
    return checkoutResult(response);
  }
  async respond(id: string, action: TransferAction) {
    const response = await this.db.rpc("respond_to_transfer", {
      p_id: id,
      p_action: action,
    });
    if (missing(response.error)) throw notYet();
    return checkoutResult(response);
  }
  /** One ticket more than a page shows that there is a next page. */
  async received(page: number): Promise<ReceivedTickets> {
    const response = await this.db.rpc("received_tickets", { p_page: page });
    if (missing(response.error)) return { offers: [], tickets: [] };
    return checkoutResult(response);
  }
}
