import "server-only";
import { pageSize, type Ticket } from "@/lib/checkout";
import type { Viewer } from "@/lib/domain";
import type { ReceivedTickets, TransferAction } from "@/lib/transfers";
import type { TransferRepository } from "@/repositories/transfers";
import { requireRole } from "@/services/authorization";

export class TransferService {
  constructor(
    private readonly repository: TransferRepository,
    private readonly viewer: Viewer,
  ) {}

  offer(ticket: string, email: string) {
    requireRole(this.viewer, "customer");
    return this.repository.offer(ticket, email);
  }
  find(id: string) {
    requireRole(this.viewer, "customer");
    return this.repository.find(id);
  }
  respond(id: string, action: TransferAction) {
    requireRole(this.viewer, "customer");
    return this.repository.respond(id, action);
  }
  received(page: number) {
    requireRole(this.viewer, "customer");
    return this.repository.received(page);
  }
  /** Every open offer and up to 500 tickets, for the pages that sort them by
      date. A ticket that moves to another page meanwhile is listed once. */
  async allReceived(): Promise<ReceivedTickets> {
    const found = new Map<string, Ticket>();
    let offers: ReceivedTickets["offers"] = [];
    for (let page = 1; page <= 20; page++) {
      const { tickets, ...rest } = await this.received(page);
      if (page === 1) offers = rest.offers;
      for (const ticket of tickets.slice(0, pageSize))
        found.set(ticket.id, ticket);
      if (tickets.length <= pageSize) break;
    }
    return { offers, tickets: [...found.values()] };
  }
}
