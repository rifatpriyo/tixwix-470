import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/domain";
import type { CatalogueFilters, EventInput, EventStatus } from "@/lib/events";
import { dateRange } from "@/lib/catalogue";
import { AppError, databaseError, forPeople } from "@/lib/errors";

/** PostgREST answers PGRST202 for a function the database does not have. Ask
    again after a minute, so applying the migration needs no restart. */
let browseRetryAt = 0;

function check(error: { code?: string; message?: string } | null) {
  // Why save_event and transition_event say no: a hall that is taken, tickets
  // that somebody has, or too many showtimes.
  if (error?.code === "PT409" && forPeople(error.message))
    throw new AppError(409, error.message!, "CONFLICT");
  if (error?.code === "22023" && forPeople(error.message))
    throw new AppError(422, error.message!, "VALIDATION_ERROR");
  if (error?.code === "PT409" || error?.code === "40001")
    throw new AppError(
      409,
      "This event has changed or is under review. Refresh before trying again.",
      "CONFLICT",
    );
  if (error?.code === "P0002")
    throw new AppError(404, "Event not found.", "NOT_FOUND");
  if (["22023", "23514", "22007", "22008"].includes(error?.code ?? ""))
    throw new AppError(
      422,
      "Check event details, schedule and ticket information.",
      "VALIDATION_ERROR",
    );
  databaseError(error);
}
export class EventRepository {
  constructor(public db: SupabaseClient<Database>) {}
  async find(id: string, publicSlug = false) {
    let query = this.db
      .from("event_details")
      .select("*")
      .eq(publicSlug ? "slug" : "id", id);
    if (publicSlug) query = query.eq("status", "published");
    const { data, error } = await query.maybeSingle();
    check(error);
    return data;
  }
  async list(
    hostId: string | null,
    status: EventStatus | "all",
    page = 1,
    oldestFirst = false,
  ) {
    let query = this.db.from("event_details").select("*", { count: "exact" });
    if (hostId) query = query.eq("host_id", hostId);
    if (status !== "all") query = query.eq("status", status);
    const { data, error, count } = await query
      .order("updated_at", { ascending: oldestFirst })
      .order("id")
      .range((page - 1) * 20, page * 20 - 1);
    check(error);
    return { events: data ?? [], total: count ?? 0, page, pageSize: 20 };
  }
  /** Whether the database can keep an event private. */
  async knowsPrivate() {
    const { error } = await this.db
      .from("events")
      .select("visibility")
      .limit(1);
    return !error;
  }
  /** Whether the database keeps lists of showtimes and ticket types, halls, sale
      dates and a limit for each customer. */
  async knowsLists() {
    const { error } = await this.db
      .from("events")
      .select("customer_limit")
      .limit(1);
    return !error;
  }
  async history(id: string) {
    const { data, error } = await this.db
      .from("event_reviews")
      .select("*")
      .eq("event_id", id)
      .order("created_at", { ascending: false })
      .order("id");
    check(error);
    return data ?? [];
  }
  async save(
    id: string | null,
    version: number | null,
    input: EventInput,
    poster: string | null,
  ) {
    const { price, sessions, tickets, ...fields } = input;
    const time = (local: string) => (local ? `${local}+06:00` : null);
    const minor = (taka: number | null) =>
      taka === null ? null : Math.round(taka * 100);
    const { data, error } = await this.db.rpc("save_event", {
      p_id: id,
      p_version: version,
      p_data: {
        ...fields,
        starts_at: time(input.starts_at),
        ends_at: time(input.ends_at),
        price_minor: minor(price),
        ...(sessions && {
          sessions: sessions.map((row) => ({
            id: row.id,
            starts_at: time(row.starts_at),
            ends_at: time(row.ends_at),
          })),
        }),
        ...(tickets && {
          tickets: tickets.map(({ price, ...row }) => ({
            ...row,
            price_minor: minor(price),
            sale_starts_at: time(row.sale_starts_at),
            sale_ends_at: time(row.sale_ends_at),
          })),
        }),
        poster,
      },
    });
    check(error);
    return data!;
  }
  async transition(
    id: string,
    version: number,
    action: string,
    feedback: string | null,
  ) {
    const { data, error } = await this.db.rpc("transition_event", {
      p_id: id,
      p_version: version,
      p_action: action,
      p_feedback: feedback,
    });
    check(error);
    return data!;
  }
  /** `full_filters` is false while the database has only search_events. Price,
      availability, sorting and date ranges are then ignored, not guessed. */
  async catalogue(filters: CatalogueFilters) {
    const range = dateRange(filters);
    const { q, category, location, min, max, available, sort, page } = filters;
    const common = { p_query: q, p_category: category, p_location: location };
    if (Date.now() >= browseRetryAt) {
      const { data, error } = await this.db.rpc("browse_events", {
        ...common,
        p_from: range?.from ?? null,
        p_to: range?.to ?? null,
        p_min: min === null ? null : Math.round(min * 100),
        p_max: max === null ? null : Math.round(max * 100),
        p_available: available,
        p_sort: sort,
        p_page: page,
      });
      if (error?.code !== "PGRST202") {
        check(error);
        return { ...data!, full_filters: true };
      }
      browseRetryAt = Date.now() + 60_000;
    }
    const { data, error } = await this.db.rpc("search_events", {
      ...common,
      p_date: range && range.from === range.to ? range.from : null,
      p_page: page,
    });
    check(error);
    return { ...data!, full_filters: false };
  }
  /** Which of these events have numbered seats, and so a seat map. It only
      decides wording and one home page strip, so a failure means "none". */
  async seated(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const { data } = await this.db
      .from("event_ticket_categories")
      .select("event_id")
      .in("event_id", ids)
      .eq("inventory_kind", "numbered");
    return new Set((data ?? []).map((row) => row.event_id));
  }
  /** The ticket category of one event that has numbered seats. */
  async numberedCategory(id: string) {
    const { data, error } = await this.db
      .from("event_ticket_categories")
      .select("id")
      .eq("event_id", id)
      .eq("inventory_kind", "numbered")
      .limit(1)
      .maybeSingle();
    check(error);
    return data?.id ?? null;
  }
  async posterFile(path: string) {
    const { data, error } = await this.db.storage
      .from("event-posters")
      .download(path);
    // "Not found" would be wrong while storage is down or too busy to answer.
    if (error && (!error.status || error.status === 429 || error.status >= 500))
      throw new AppError(503, "The poster is temporarily unavailable.");
    return data;
  }
}
