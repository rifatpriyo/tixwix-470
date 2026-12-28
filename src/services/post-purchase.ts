import "server-only";
import type { z } from "zod";
import type { Viewer } from "@/lib/domain";
import type {
  bookingAction,
  Notice,
  operationsAction,
  RefundRecord,
  reviewAction,
  ReviewQueues,
  waitlistAction,
} from "@/lib/post-purchase";
import { byLabel } from "@/lib/utils";
import { PostPurchaseRepository } from "@/repositories/post-purchase";
import { requireRole } from "@/services/authorization";
import {
  requireDemoPayments,
  simulateDemoRefund,
} from "@/services/demo-payments";

export class PostPurchaseService {
  constructor(
    private readonly repository: PostPurchaseRepository,
    private readonly viewer: Viewer,
  ) {}

  async booking(id: string) {
    requireRole(this.viewer, "customer");
    const care = await this.repository.run("booking_care", { p_booking: id });
    return { ...care, options: byLabel(care.options) };
  }
  async changeBooking(id: string, input: z.infer<typeof bookingAction>) {
    requireRole(this.viewer, "customer");
    switch (input.action) {
      case "legacy_review":
        return {
          care: await this.repository.run("request_legacy_review", {
            p_booking: id,
          }),
        };
      case "accept":
        return {
          care: await this.repository.run("accept_reschedule", {
            p_booking: id,
            p_change: input.change_id,
          }),
        };
      case "settle": {
        requireDemoPayments();
        const refund = await this.repository.run("playable_refund", {
          p_booking: id,
          p_refund: input.refund_id,
        });
        return { refund: await this.settle(refund) };
      }
      case "refund": {
        const refund = await this.repository.run("request_refund", {
          p_booking: id,
          p_key: input.idempotency_key,
          p_tickets: input.ticket_ids,
          p_mode: input.mode,
          p_amount: input.amount_minor,
          p_change: input.change_id,
        });
        // The refund is asked for, whatever comes next. When it cannot be settled
        // now, the page offers to look again.
        return { refund: await this.settle(refund).catch(() => refund) };
      }
    }
  }
  /** Sends the money back, once: the refund's own id is the reference, so asking
      again changes nothing. Somebody has to look at an uncertain one. */
  private async settle(refund: RefundRecord) {
    return refund.state === "processing" && refund.provider === "demo"
      ? simulateDemoRefund(refund, "succeeded")
      : refund;
  }
  waitlist(page: number, entry?: string) {
    requireRole(this.viewer, "customer");
    return this.repository.run("list_waitlist", {
      p_page: page,
      p_entry: entry ?? null,
    });
  }
  changeWaitlist(input: z.infer<typeof waitlistAction>) {
    requireRole(this.viewer, "customer");
    return input.action === "join"
      ? this.repository.run("join_waitlist", {
          p_session: input.session_id,
          p_category: input.category_id,
          p_quantity: input.quantity,
        })
      : this.repository.run("respond_to_waitlist", {
          p_entry: input.entry_id,
          p_action: input.action,
        });
  }
  operations(id: string) {
    requireRole(this.viewer, "host");
    return this.repository.run("event_operations", { p_event: id });
  }
  async changeOperations(id: string, input: z.infer<typeof operationsAction>) {
    requireRole(this.viewer, "host");
    if (input.action === "policy")
      return {
        policy: await this.repository.run("save_refund_policy", {
          p_event: id,
          p_expected: input.expected_policy,
          p_hours: input.cutoff_hours,
          p_percent: input.refund_percent,
        }),
      };
    return {
      operations: await this.repository.run("change_schedule", {
        p_event: id,
        p_key: input.idempotency_key,
        p_session: input.session_id,
        p_action: input.action,
        p_reason: input.reason,
        p_new_start: input.new_start,
        p_expected: input.expected,
      }),
    };
  }
  async inbox(page: number) {
    const notices = await this.repository.run("notification_inbox", {
      p_page: page,
    });
    // A newer database sends the title itself, also to somebody who was given a
    // ticket and has no booking to look it up in.
    const titles = await this.eventTitles(
      notices.filter(({ event_title }) => !event_title),
    ).catch(() => new Map<string, string>());
    return notices.map((notice) => {
      if (notice.event_title) return notice;
      const title = titles.get(notice.booking_id ?? notice.waitlist_id ?? "");
      return title ? { ...notice, event_title: title } : notice;
    });
  }
  /** Event titles by the booking or waitlist entry a notification points at.
      "Session canceled" and the host's words may not say which event. */
  private async eventTitles(notices: Notice[]) {
    const bookings = notices.flatMap(({ booking_id }) => booking_id ?? []);
    const [booked, waiting] = await Promise.all([
      bookings.length
        ? this.repository.bookedEvents([...new Set(bookings)])
        : [],
      notices.some(({ waitlist_id }) => waitlist_id)
        ? this.repository.run("list_waitlist", { p_page: 1, p_entry: null })
        : [],
    ]);
    return new Map([
      ...booked.flatMap(({ id, confirmed_event_title: title }) =>
        title ? [[id, title] as const] : [],
      ),
      ...waiting.map((entry) => [entry.id, entry.event_title] as const),
    ]);
  }
  sendsEmails() {
    return this.repository.sendsEmails();
  }
  readNotice(id: string) {
    return this.repository.run("read_notification", { p_id: id });
  }
  async review(page: number): Promise<ReviewQueues> {
    requireRole(this.viewer, "admin");
    const [review, emails] = await Promise.all([
      this.repository.run("post_purchase_review", { p_page: page }),
      this.repository.emailFailures(page),
    ]);
    return emails ? { ...review, email_failures: emails } : review;
  }
  async resolve(input: z.infer<typeof reviewAction>) {
    requireRole(this.viewer, "admin");
    if (input.action === "legacy")
      return {
        review: await this.repository.run("review_legacy_refund", {
          p_booking: input.booking_id,
          p_action: input.decision,
          p_cutoff: input.cutoff_hours,
          p_percent: input.refund_percent,
          p_note: input.note,
        }),
      };
    return {
      refund: await this.repository.run("resolve_refund", {
        p_refund: input.refund_id,
        p_outcome: input.outcome,
        p_note: input.note,
        p_reference: input.provider_reference,
      }),
    };
  }
}
