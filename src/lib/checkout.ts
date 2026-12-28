import { paymentMethod } from "@/lib/payment-methods";
import { z } from "zod";

export const idSchema = z.string().uuid();
export const pageSchema = z.coerce.number().int().min(1).max(1000).default(1);
export const pageSize = 25;
const minorAmount = z.number().int().min(0).max(20_000_000_000);
const version = z.number().int().positive().max(2_147_483_647);
const promoCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{2,31}$/);
export const checkoutPromoSchema = z.object({ code: promoCode.nullable() });
export const checkoutPointsSchema = z.object({
  points: z
    .int("Enter a whole number of points.")
    .min(0, "Enter a whole number of points.")
    .max(1_000_000_000, "Enter fewer points."),
});

export const promoCampaignSchema = z
  .object({
    code: promoCode,
    kind: z.enum(["fixed", "percent"]),
    value: minorAmount.min(1),
    starts_at: z.iso.datetime({ offset: true }),
    ends_at: z.iso.datetime({ offset: true }),
    minimum_subtotal_minor: minorAmount,
    usage_limit: version.nullable(),
    per_customer_limit: version.nullable(),
    enabled: z.boolean(),
  })
  .superRefine((campaign, context) => {
    if (campaign.kind === "percent" && campaign.value > 100)
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Enter a whole percentage from 1 to 100.",
      });
    if (Date.parse(campaign.starts_at) >= Date.parse(campaign.ends_at))
      context.addIssue({
        code: "custom",
        path: ["ends_at"],
        message: "End time must follow start time.",
      });
  });

export const savePromoSchema = z
  .object({
    id: idSchema.nullable(),
    version: version.nullable(),
    campaign: promoCampaignSchema,
  })
  .refine(({ id, version }) => (id === null) === (version === null), {
    path: ["version"],
    message: "Provide the current campaign version to edit it.",
  });

export const startPaymentSchema = z.object({
  idempotency_key: idSchema,
  quote_version: version,
  refund_policy_id: idSchema,
});
/** Only which account. What comes of it is not the browser's to say, so anything
    else that it sends is left out. */
export const paySchema = z.object({
  method: z
    .string("Choose how to pay.")
    .refine((id) => paymentMethod(id), "Choose how to pay."),
});
export const demoOutcome = z.enum(["succeeded", "failed"]);
export const demoCallbackSchema = z.strictObject({
  provider_event_id: idSchema,
  attempt_id: idSchema,
  booking_id: idSchema,
  amount_minor: minorAmount,
  currency: z.string().regex(/^[A-Z]{3}$/),
  outcome: demoOutcome,
});

export const admissionSchema = z.object({
  event_id: idSchema,
  session_id: idSchema,
  code: z.string().trim().min(1).max(128),
});

export type PromoCampaign = z.infer<typeof promoCampaignSchema> & {
  id: string;
  event_id: string;
  version: number;
};
/** What a campaign is doing now. */
export const promoState = (
  campaign: Pick<PromoCampaign, "enabled" | "starts_at" | "ends_at">,
  now: number,
) =>
  !campaign.enabled
    ? "off"
    : Date.parse(campaign.ends_at) <= now
      ? "ended"
      : Date.parse(campaign.starts_at) > now
        ? "scheduled"
        : "running";
/** What is left to pay, counted as apply_checkout_promo counts it. Only for an
    example: the database works out what a customer pays. */
export const afterPromo = (
  { kind, value }: Pick<PromoCampaign, "kind" | "value">,
  subtotal: number,
) =>
  subtotal -
  Math.min(
    subtotal,
    kind === "percent" ? Math.floor((subtotal * value) / 100) : value,
  );
export type PaymentAttempt = {
  id: string;
  booking_id: string;
  quote_version: number;
  provider: "demo";
  state: "pending" | "failed" | "expired" | "succeeded";
  subtotal_minor: number;
  discount_minor: number;
  amount_minor: number;
  promo_code: string | null;
  /** Missing on a database without 20261231090000_complaints_and_points.sql. */
  points_used?: number;
  /** An id from lib/payment-methods.ts. Null on an older payment, and missing on
      a database without 20270103090000_payments_and_payouts.sql. */
  method?: string | null;
  currency: "BDT";
  expires_at: string;
  created_at: string;
};

export const reconciliationMessages = {
  amount_mismatch: "The reported amount differs from the checkout total.",
  currency_mismatch:
    "The reported currency differs from the checkout currency.",
  hold_expired: "The payment arrived after the reservation expired.",
  hold_released: "The payment arrived after the reservation was released.",
  session_unavailable: "The session was unavailable when the payment arrived.",
  already_paid: "An additional successful payment arrived for this booking.",
  attempt_closed: "The payment arrived after this attempt closed.",
};
export type Reconciliation = {
  reference: string;
  reason: keyof typeof reconciliationMessages;
  received_at: string;
};
export type PaymentReceipt = Omit<Reconciliation, "reason"> & {
  reason: Reconciliation["reason"] | null;
  result: "confirmed" | "failed" | "ignored" | "reconciliation";
};
export type ReconciliationEntry = Reconciliation & {
  booking_id: string;
  booking_state: "pending" | "confirmed" | "expired" | "canceled";
  event_title: string;
  attempt_id: string;
  outcome: z.infer<typeof demoOutcome>;
  amount_minor: number;
  currency: string;
  expected_amount_minor: number;
  expected_currency: "BDT";
};

export type Ticket = {
  id: string;
  /** Null for somebody who was given the ticket. */
  booking_id: string | null;
  session_id: string;
  /** This and `transfer` are missing on a database without
      20261224090000_ticket_transfers.sql. */
  event_id?: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  category_name: string;
  label: string;
  is_numbered: boolean;
  admission_number: number;
  code: string;
  /** "passed_on": what the buyer sees when somebody else has the ticket. */
  status:
    "valid" | "canceled" | "refund_pending" | "schedule_hold" | "passed_on";
  checked_in_at: string | null;
  transfer?: {
    /** Why it cannot be sent now, as a sentence. */
    refusal: string | null;
    offer: { id: string; to_email: string; expires_at: string } | null;
    /** The address that this person typed, once it was accepted. */
    passed_to: string | null;
    /** A display name, on a ticket that this person was given. */
    received_from: string | null;
  };
};

export type ConfirmedBooking = {
  id: string;
  event_title: string;
  venue_name: string;
  starts_at: string;
  confirmed_at: string;
};

export type AdmissionEvent = {
  id: string;
  title: string;
  sessions: { id: string; starts_at: string }[];
};
export type CheckInResult =
  | {
      status: "accepted" | "already_checked_in";
      checked_in_at: string;
      /** The seat, or the category's name for a ticket without one. Both of
          these are missing in databases without sections. */
      label?: string;
      category_name?: string;
    }
  | {
      status: "invalid";
      /** The ticket was passed on, and this is the code from before. */
      reason?: "transferred";
    }
  | { status: "wrong_session" };

/** Made from the ids, so that a payment has the same number on every page. */
export const receiptNumber = (payment: Pick<PaymentAttempt, "id">) =>
  `TWR-${payment.id.slice(0, 8).toUpperCase()}`;

export const ticketCode = (code: string) =>
  code.match(/.{1,4}/g)?.join("-") ?? code;
export const admissionLabel = (ticket: Ticket) =>
  ticket.is_numbered
    ? ticket.label
    : `${ticket.category_name} · Admission ${ticket.admission_number}`;
