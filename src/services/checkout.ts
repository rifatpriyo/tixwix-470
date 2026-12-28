import "server-only";
import type { z } from "zod";
import { pageSize, type ConfirmedBooking } from "@/lib/checkout";
import type { MyBooking } from "@/lib/my-tickets";
import type { Viewer } from "@/lib/domain";
import type {
  admissionSchema,
  savePromoSchema,
  startPaymentSchema,
} from "@/lib/checkout";
import { AppError } from "@/lib/errors";
import { paymentMethod } from "@/lib/payment-methods";
import { byLabel } from "@/lib/utils";
import { CheckoutRepository } from "@/repositories/checkout";
import { requireRole } from "@/services/authorization";
import {
  requireDemoPayments,
  simulateDemoPayment,
} from "@/services/demo-payments";

export class CheckoutService {
  constructor(
    readonly repository: CheckoutRepository,
    private readonly viewer: Viewer,
  ) {}

  applyPromo(booking: string, code: string | null) {
    requireRole(this.viewer, "customer");
    return this.repository.applyPromo(booking, code);
  }
  startPayment(booking: string, input: z.infer<typeof startPaymentSchema>) {
    requireRole(this.viewer, "customer");
    requireDemoPayments();
    return this.repository.startPayment(
      booking,
      input.idempotency_key,
      input.quote_version,
      input.refund_policy_id,
    );
  }
  /** The account decides how the payment ends, and only this server knows how. */
  async pay(booking: string, attempt: string, id: string) {
    requireRole(this.viewer, "customer");
    requireDemoPayments();
    const method = paymentMethod(id);
    if (!method)
      throw new AppError(422, "Choose how to pay.", "VALIDATION_ERROR");
    const payable = await this.repository.chooseMethod(
      booking,
      attempt,
      method.id,
    );
    return simulateDemoPayment(
      payable,
      method.refusal ? "failed" : "succeeded",
    );
  }
  campaigns(event: string) {
    this.requireManager();
    return this.repository.campaigns(event);
  }
  saveCampaign(event: string, input: z.infer<typeof savePromoSchema>) {
    this.requireManager();
    return this.repository.saveCampaign(event, input);
  }
  async bookingTickets(booking: string) {
    requireRole(this.viewer, "customer");
    return byLabel(await this.repository.bookingTickets(booking));
  }
  ticket(id: string) {
    requireRole(this.viewer, "customer");
    return this.repository.ticket(id);
  }
  confirmedBookings(page: number) {
    requireRole(this.viewer, "customer");
    return this.repository.confirmedBookings(page);
  }
  /** Every confirmed booking, up to 500. The database lists them by the day
      they were bought, so sorting them by date needs all of them. */
  async allBookings() {
    const found = new Map<string, ConfirmedBooking>();
    for (let page = 1; page <= 20; page++) {
      const rows = await this.confirmedBookings(page);
      for (const row of rows.slice(0, pageSize)) found.set(row.id, row);
      if (rows.length <= pageSize) break;
    }
    return [...found.values()];
  }
  /** Adds the seats of the first few bookings, without their codes. */
  withTickets(bookings: ConfirmedBooking[]): Promise<MyBooking[]> {
    return Promise.all(
      bookings.map(async (booking, index) => {
        const tickets =
          index < 6
            ? await this.bookingTickets(booking.id).catch(() => undefined)
            : undefined;
        return {
          ...booking,
          tickets: tickets?.map(({ label, status }) => ({ label, status })),
        };
      }),
    );
  }
  admissionEvents() {
    this.requireManager();
    return this.repository.admissionEvents();
  }
  checkIn(input: z.infer<typeof admissionSchema>) {
    this.requireManager();
    return this.repository.checkIn(input);
  }
  reconciliation(page: number) {
    requireRole(this.viewer, "admin");
    return this.repository.reconciliation(page);
  }
  private requireManager() {
    if (
      !this.viewer.roles.includes("host") &&
      !this.viewer.roles.includes("admin")
    )
      throw new AppError(403, "Event management access required.", "FORBIDDEN");
  }
}
