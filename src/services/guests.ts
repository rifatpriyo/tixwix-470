import "server-only";
import type { Viewer } from "@/lib/domain";
import type { InvitationAnswer, InviteInput } from "@/lib/guest-schemas";
import type { GuestRepository } from "@/repositories/guests";
import { requireRole } from "@/services/authorization";

/** The database checks again that the event is this host's, and that an
    invitation is this guest's. */
export class GuestService {
  constructor(
    private readonly repository: GuestRepository,
    private readonly viewer: Viewer,
  ) {}

  list(event: string, page: number) {
    requireRole(this.viewer, "host");
    return this.repository.list(event, page);
  }
  invite(event: string, input: InviteInput) {
    requireRole(this.viewer, "host");
    return this.repository.invite(event, input);
  }
  withdraw(id: string) {
    requireRole(this.viewer, "host");
    return this.repository.withdraw(id);
  }
  respond(id: string, action: InvitationAnswer) {
    requireRole(this.viewer, "customer");
    return this.repository.respond(id, action);
  }
}
