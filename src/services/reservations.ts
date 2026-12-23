import "server-only";
import type { Viewer } from "@/lib/domain";
import { ReservationRepository } from "@/repositories/reservations";
import { requireRole } from "@/services/authorization";
import {
  checkoutSchema,
  seatingSchema,
  type CheckoutInput,
  type SeatingInput,
} from "@/lib/reservations";
import { layoutSchema, type LayoutInput } from "@/lib/seating";
import { byLabel } from "@/lib/utils";
export class ReservationService {
  constructor(
    readonly repository: ReservationRepository,
    readonly viewer: Viewer,
  ) {}
  create(input: CheckoutInput) {
    requireRole(this.viewer, "customer");
    return this.repository.create(checkoutSchema.parse(input));
  }
  async get(id: string, release = false) {
    requireRole(this.viewer, "customer");
    const booking = await this.repository.get(id, release);
    return { ...booking, items: byLabel(booking.items) };
  }
  seating(event: string, input: SeatingInput) {
    requireRole(this.viewer, "host");
    return this.repository.seating(event, seatingSchema.parse(input));
  }
  /** The database lets the event's host and administrators read it. */
  layout(event: string) {
    return this.repository.layout(event);
  }
  saveLayout(event: string, input: LayoutInput) {
    requireRole(this.viewer, "host");
    return this.repository.saveLayout(event, layoutSchema.parse(input));
  }
}
