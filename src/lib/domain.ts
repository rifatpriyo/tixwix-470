import type {
  BookingCare,
  EventOperations,
  Notice,
  RefundPolicy,
  RefundRecord,
  EmailFailure,
  ReviewQueues,
  WaitlistEntry,
} from "./post-purchase";
import type { Inventory, Reservation } from "./reservations";
import type {
  CaseList,
  Decision,
  EventRatings,
  OwnRating,
  RatingCase,
  Reason,
  Visit,
} from "./ratings";
import type { GuestList, Invitation } from "./guests";
import type {
  Earnings,
  Payout,
  PayoutAccount,
  PayoutDetails,
  Settlement,
  SettlementList,
  SettlementSummary,
} from "./payouts";
import type {
  AdminComplaint,
  BuyerComplaint,
  ComplaintList,
  HostComplaint,
  Topic,
} from "./complaints";
import type { Kind, KnowledgeEntry } from "./assistant";
import type { MyPoints, PointRules } from "./points";
import type { HostReport, ReportRow } from "./reports";
import type { ReceivedTickets, Transfer, TransferAction } from "./transfers";
import type { LayoutInput, SeatingLayout } from "./seating";
import type { EventDetail, EventRecord, EventReview } from "./events";
import type {
  AdmissionEvent,
  CheckInResult,
  ConfirmedBooking,
  PaymentAttempt,
  PaymentReceipt,
  PromoCampaign,
  ReconciliationEntry,
  Ticket,
} from "./checkout";
export type Role = "customer" | "host" | "admin";
export type ApplicationStatus = "pending" | "approved" | "rejected";
export type Profile = {
  id: string;
  display_name: string;
  created_at: string;
  updated_at: string;
};
export type UserRole = {
  user_id: string;
  role: Role;
  granted_by: string | null;
  created_at: string;
};
export type HostApplication = {
  id: string;
  applicant_id: string;
  previous_application_id: string | null;
  organizer_name: string;
  contact_email: string;
  contact_phone: string;
  description: string;
  status: ApplicationStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  feedback: string | null;
  created_at: string;
  updated_at: string;
};
export type HostProfile = {
  user_id: string;
  application_id: string;
  organizer_name: string;
  contact_email: string;
  contact_phone: string;
  description: string;
  approved_at: string;
};
export type Review = {
  id: string;
  application_id: string;
  reviewer_id: string | null;
  decision: "approved" | "rejected";
  feedback: string | null;
  created_at: string;
};
export type Viewer = { id: string; email: string; roles: Role[] };
type Table<T> = {
  Row: T;
  Insert: Partial<T>;
  Update: Partial<T>;
  Relationships: [];
};
export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile>;
      user_roles: Table<UserRole>;
      host_applications: Table<HostApplication>;
      host_profiles: Table<HostProfile>;
      host_application_reviews: Table<Review>;
      events: Table<EventRecord>;
      event_reviews: Table<EventReview>;
      event_ticket_categories: Table<{
        id: string;
        event_id: string;
        inventory_kind: "numbered" | "general_admission";
      }>;
      /** Only what the site reads from it. */
      bookings: Table<{ id: string; confirmed_event_title: string | null }>;
    };
    Views: { event_details: { Row: EventDetail; Relationships: [] } };
    Functions: {
      list_waitlist: {
        Args: { p_page: number; p_entry: string | null };
        Returns: WaitlistEntry[];
      };
      join_waitlist: {
        Args: { p_session: string; p_category: string; p_quantity: number };
        Returns: WaitlistEntry;
      };
      respond_to_waitlist: {
        Args: { p_entry: string; p_action: string };
        Returns: WaitlistEntry;
      };
      booking_care: { Args: { p_booking: string }; Returns: BookingCare };
      request_legacy_review: {
        Args: { p_booking: string };
        Returns: BookingCare;
      };
      review_legacy_refund: {
        Args: {
          p_booking: string;
          p_action: string;
          p_cutoff: number;
          p_percent: number;
          p_note: string;
        };
        Returns: Record<string, unknown>;
      };
      request_refund: {
        Args: {
          p_booking: string;
          p_key: string;
          p_tickets: string[];
          p_mode: string;
          p_amount: number;
          p_change: string | null;
        };
        Returns: RefundRecord;
      };
      playable_refund: {
        Args: { p_booking: string; p_refund: string };
        Returns: RefundRecord;
      };
      record_refund_callback: {
        Args: {
          p_reference: string;
          p_refund: string;
          p_amount: number;
          p_currency: string;
          p_outcome: string;
        };
        Returns: RefundRecord;
      };
      resolve_refund: {
        Args: {
          p_refund: string;
          p_outcome: string;
          p_note: string;
          p_reference: string;
        };
        Returns: RefundRecord;
      };
      accept_reschedule: {
        Args: { p_booking: string; p_change: string };
        Returns: BookingCare;
      };
      event_operations: { Args: { p_event: string }; Returns: EventOperations };
      save_refund_policy: {
        Args: {
          p_event: string;
          p_expected: string;
          p_hours: number;
          p_percent: number;
        };
        Returns: RefundPolicy;
      };
      change_schedule: {
        Args: {
          p_event: string;
          p_key: string;
          p_session: string | null;
          p_action: string;
          p_reason: string;
          p_new_start: string | null;
          p_expected: Record<
            string,
            { revision: number; starts_at: string; ends_at: string | null }
          >;
        };
        Returns: EventOperations;
      };
      run_waitlist_sweep: { Args: { p_limit: number }; Returns: number };
      deliver_notices: {
        Args: { p_limit: number };
        Returns: Record<string, number>;
      };
      notification_inbox: { Args: { p_page: number }; Returns: Notice[] };
      read_notification: {
        Args: { p_id: string };
        Returns: { id: string; read_at: string };
      };
      post_purchase_review: { Args: { p_page: number }; Returns: ReviewQueues };
      /** These two come with 20270102090000_notice_emails.sql. */
      notice_emails_ready: { Args: Record<never, never>; Returns: boolean };
      notice_email_failures: {
        Args: { p_page: number };
        Returns: EmailFailure[];
      };
      session_availability: { Args: { p_session: string }; Returns: Inventory };
      create_reservation: {
        Args: {
          p_session: string;
          p_key: string;
          p_seats: string[];
          p_ga: { category_id: string; quantity: number }[];
        };
        Returns: Reservation;
      };
      reservation: {
        Args: { p_id: string; p_release: boolean };
        Returns: Reservation;
      };
      apply_checkout_promo: {
        Args: { p_id: string; p_code: string | null };
        Returns: Reservation;
      };
      begin_demo_payment: {
        Args: {
          p_id: string;
          p_key: string;
          p_quote_version: number;
          p_policy: string;
        };
        Returns: PaymentAttempt;
      };
      playable_demo_payment: {
        Args: { p_booking: string; p_attempt: string };
        Returns: PaymentAttempt;
      };
      record_demo_callback: {
        Args: {
          p_provider_event: string;
          p_attempt: string;
          p_booking: string;
          p_amount: number;
          p_currency: string;
          p_outcome: "succeeded" | "failed";
        };
        Returns: PaymentReceipt;
      };
      list_promos: { Args: { p_event: string }; Returns: PromoCampaign[] };
      save_promo: {
        Args: {
          p_event: string;
          p_id: string | null;
          p_version: number | null;
          p_data: Omit<PromoCampaign, "id" | "event_id" | "version">;
        };
        Returns: PromoCampaign;
      };
      booking_tickets: { Args: { p_booking: string }; Returns: Ticket[] };
      owned_ticket: { Args: { p_ticket: string }; Returns: Ticket };
      confirmed_bookings: {
        Args: { p_page: number };
        Returns: ConfirmedBooking[];
      };
      admission_events: {
        Args: Record<never, never>;
        Returns: AdmissionEvent[];
      };
      check_in_ticket: {
        Args: { p_event: string; p_session: string; p_code: string };
        Returns: CheckInResult;
      };
      /** These four come with 20261224090000_ticket_transfers.sql. */
      offer_ticket: {
        Args: { p_ticket: string; p_email: string };
        Returns: Transfer;
      };
      ticket_transfer: { Args: { p_id: string }; Returns: Transfer };
      respond_to_transfer: {
        Args: { p_id: string; p_action: TransferAction };
        Returns: Transfer;
      };
      received_tickets: { Args: { p_page: number }; Returns: ReceivedTickets };
      /** These two come with 20261226090000_host_reports.sql. */
      host_report: {
        Args: {
          p_event: string | null;
          p_session: string | null;
          p_from: string;
          p_to: string;
        };
        Returns: HostReport;
      };
      host_report_rows: {
        Args: {
          p_event: string | null;
          p_session: string | null;
          p_from: string;
          p_to: string;
          p_page: number;
        };
        Returns: ReportRow[];
      };
      /** These six come with 20261227090000_attendee_ratings.sql. */
      event_ratings: {
        Args: { p_event: string; p_page: number };
        Returns: EventRatings;
      };
      my_visits: { Args: { p_page: number }; Returns: Visit[] };
      save_rating: {
        Args: { p_event: string; p_stars: number; p_body: string };
        Returns: OwnRating;
      };
      report_rating: {
        Args: { p_id: string; p_reason: Reason; p_note: string };
        Returns: { reported: true };
      };
      rating_queue: {
        Args: { p_list: CaseList; p_page: number };
        Returns: RatingCase[];
      };
      decide_rating: {
        Args: {
          p_id: string;
          p_version: number;
          p_action: Decision;
          p_note: string;
        };
        Returns: RatingCase;
      };
      /** These five come with 20261228090000_private_events.sql. */
      event_guests: {
        Args: { p_event: string; p_page: number };
        Returns: GuestList;
      };
      invite_guest: {
        Args: {
          p_event: string;
          p_email: string;
          p_limit: number;
          p_reply_by: string;
        };
        Returns: Invitation;
      };
      withdraw_invitation: { Args: { p_id: string }; Returns: Invitation };
      my_invitation: { Args: { p_event: string }; Returns: Invitation | null };
      respond_to_invitation: {
        Args: { p_id: string; p_action: "accept" | "decline" };
        Returns: Invitation;
      };
      /** These six come with 20270103090000_payments_and_payouts.sql. */
      choose_payment_method: {
        Args: { p_booking: string; p_attempt: string; p_method: string };
        Returns: PaymentAttempt;
      };
      payout_account: {
        Args: Record<never, never>;
        Returns: { account: PayoutAccount | null };
      };
      save_payout_account: {
        Args: {
          p_kind: PayoutAccount["kind"];
          p_holder: string;
          p_provider: string;
          p_last4: string;
        };
        Returns: { account: PayoutAccount | null };
      };
      request_payout_to_account: {
        Args: { p_amount: number | null };
        Returns: Payout;
      };
      payout_details: { Args: { p_id: string }; Returns: PayoutDetails };
      settlement_summary: {
        Args: Record<never, never>;
        Returns: SettlementSummary;
      };
      /** These five come with 20261229090000_host_payouts.sql. */
      platform_fee_percent: { Args: Record<never, never>; Returns: number };
      host_earnings: { Args: { p_page: number }; Returns: Earnings };
      request_payout: { Args: Record<never, never>; Returns: Payout };
      settlement_queue: {
        Args: { p_list: SettlementList; p_page: number };
        Returns: Settlement[];
      };
      decide_payout: {
        Args: { p_id: string; p_action: "approve" | "reject"; p_words: string };
        Returns: Settlement;
      };
      /** These ten come with 20261231090000_complaints_and_points.sql. */
      booking_complaints: {
        Args: { p_booking: string };
        Returns: BuyerComplaint[];
      };
      open_complaint: {
        Args: { p_booking: string; p_topic: Topic; p_words: string };
        Returns: BuyerComplaint;
      };
      continue_complaint: {
        Args: {
          p_id: string;
          p_action: "reply" | "solve" | "pass_on";
          p_words: string | null;
        };
        Returns: BuyerComplaint;
      };
      host_complaints: { Args: { p_page: number }; Returns: HostComplaint[] };
      answer_complaint: {
        Args: { p_id: string; p_words: string };
        Returns: HostComplaint;
      };
      complaint_queue: {
        Args: { p_list: ComplaintList; p_page: number };
        Returns: AdminComplaint[];
      };
      decide_complaint: {
        Args: {
          p_id: string;
          p_outcome: "accepted" | "rejected";
          p_note: string;
        };
        Returns: AdminComplaint;
      };
      apply_checkout_points: {
        Args: { p_id: string; p_points: number };
        Returns: Reservation;
      };
      point_rules: { Args: Record<never, never>; Returns: PointRules };
      my_points: { Args: { p_page: number }; Returns: MyPoints };
      /** These four come with 20270101090000_event_assistant.sql. */
      event_knowledge: { Args: { p_event: string }; Returns: KnowledgeEntry[] };
      save_knowledge: {
        Args: {
          p_event: string;
          p_id: string | null;
          p_kind: Kind;
          p_title: string;
          p_body: string;
          p_published: boolean;
        };
        Returns: KnowledgeEntry;
      };
      delete_knowledge: {
        Args: { p_event: string; p_id: string };
        Returns: { id: string };
      };
      ask_assistant: {
        Args: { p_event: string; p_question: string };
        Returns: {
          refund_policy: RefundPolicy;
          /** For each ticket type in each session that is still to come. */
          free: { session_id: string; category_id: string; free: number }[];
          entries: Pick<KnowledgeEntry, "kind" | "title" | "body">[];
        };
      };
      reconciliation_queue: {
        Args: { p_page: number };
        Returns: ReconciliationEntry[];
      };
      assign_seating: {
        Args: {
          p_event: string;
          p_version: number;
          p_category: string;
          p_rows: number;
          p_columns: number;
        };
        Returns: undefined;
      };
      /** These two come with 20261223090000_seating_sections.sql. */
      seating_layout: { Args: { p_event: string }; Returns: SeatingLayout };
      save_seating: {
        Args: {
          p_event: string;
          p_version: number;
          p_layout: LayoutInput["layout"];
        };
        Returns: SeatingLayout;
      };
      save_event: {
        Args: {
          p_id: string | null;
          p_version: number | null;
          p_data: Record<string, unknown>;
        };
        Returns: EventRecord;
      };
      transition_event: {
        Args: {
          p_id: string;
          p_version: number;
          p_action: string;
          p_feedback: string | null;
        };
        Returns: EventRecord;
      };
      browse_events: {
        Args: {
          p_query: string;
          p_category: string;
          p_location: string;
          p_from: string | null;
          p_to: string | null;
          p_min: number | null;
          p_max: number | null;
          p_available: boolean;
          p_sort: string;
          p_page: number;
        };
        Returns: {
          events: EventDetail[];
          total: number;
          page: number;
          pageSize: number;
        };
      };
      search_events: {
        Args: {
          p_query: string;
          p_category: string;
          p_location: string;
          p_date: string | null;
          p_page: number;
        };
        Returns: {
          events: EventDetail[];
          total: number;
          page: number;
          pageSize: number;
        };
      };
      has_role: { Args: { requested_role: string }; Returns: boolean };
      submit_host_application: {
        Args: {
          p_organizer_name: string;
          p_contact_email: string;
          p_contact_phone: string;
          p_description: string;
        };
        Returns: HostApplication;
      };
      review_host_application: {
        Args: {
          p_application_id: string;
          p_decision: string;
          p_feedback: string | null;
        };
        Returns: HostApplication;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
