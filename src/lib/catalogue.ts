import {
  bdt,
  dhakaDay,
  type CatalogueFilters,
  type EventDetail,
} from "@/lib/events";

const day = 86_400_000;
/** The calendar day in Dhaka, as YYYY-MM-DD. */
export const dhakaCalendarDay = (time: number) =>
  new Date(time + 21_600_000).toISOString().slice(0, 10);
/** A calendar day so many days later, or earlier. */
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);

export const quickDates = {
  today: "Today",
  weekend: "This weekend",
  week: "Next 7 days",
} as const;
export type DateRange = { from: string; to: string };

/** Dhaka days, both included. A typed date wins over a quick date. */
export function dateRange(
  { date, when }: Pick<CatalogueFilters, "date" | "when">,
  now = Date.now(),
): DateRange | null {
  if (date) return { from: date, to: date };
  const today = dhakaCalendarDay(now);
  if (when === "today") return { from: today, to: today };
  if (when === "week") return { from: today, to: addDays(today, 6) };
  if (when === "weekend") {
    // Friday and Saturday. On Saturday only today is left of it.
    const saturday = addDays(today, 6 - new Date(today).getUTCDay());
    const friday = addDays(saturday, -1);
    return { from: friday > today ? friday : today, to: saturday };
  }
  return null;
}

/** Filters that need the browse_events database function. */
export const needsFullSearch = (filters: CatalogueFilters) =>
  filters.min !== null ||
  filters.max !== null ||
  filters.available ||
  filters.sort !== "soonest" ||
  (!filters.date && ["weekend", "week"].includes(filters.when));

/** A shareable address that holds only what differs from the defaults. */
export function catalogueHref(
  path: string,
  filters: CatalogueFilters,
  changes: Partial<CatalogueFilters> = {},
) {
  // Any other change starts again from the first page.
  const next = { ...filters, page: 1, ...changes };
  const query = new URLSearchParams();
  for (const key of ["q", "category", "location", "date"] as const)
    if (next[key]) query.set(key, next[key]);
  if (next.when && !next.date) query.set("when", next.when);
  if (next.min !== null) query.set("min", String(next.min));
  if (next.max !== null) query.set("max", String(next.max));
  if (next.available) query.set("available", "1");
  if (next.sort !== "soonest") query.set("sort", next.sort);
  if (next.page > 1) query.set("page", String(next.page));
  return query.size ? `${path}?${query}` : path;
}

export type ActiveFilter = {
  name: string;
  value: string;
  without: Partial<CatalogueFilters>;
};
/** What the chips say, and what each one removes. */
export function activeFilters(filters: CatalogueFilters): ActiveFilter[] {
  const { q, category, location, date, when, min, max } = filters;
  const taka = (value: number) => bdt(value * 100);
  const price =
    min !== null && max !== null
      ? `${taka(min)} to ${taka(max)}`
      : min !== null
        ? `${taka(min)} or more`
        : max !== null
          ? `Up to ${taka(max)}`
          : "";
  return [
    { name: "Title", value: q && `“${q}”`, without: { q: "" } },
    {
      name: "Category",
      value: category && category[0].toUpperCase() + category.slice(1),
      without: { category: "" as const },
    },
    { name: "City", value: location, without: { location: "" } },
    {
      name: "Date",
      value: date
        ? dhakaDay(`${date}T00:00:00+06:00`)
        : when && quickDates[when],
      without: { date: "", when: "" as const },
    },
    { name: "Price", value: price, without: { min: null, max: null } },
    {
      name: "Availability",
      value: filters.available ? "Tickets available" : "",
      without: { available: false },
    },
  ].filter(({ value }) => value);
}

/** The start time a card should show: the first open session on the days that
    were asked for, or the next one. */
export function sessionToShow(
  event: Pick<EventDetail, "sessions" | "next_session">,
  range: DateRange | null,
) {
  if (!range) return event.next_session;
  const starts = event.sessions
    .filter((s) => !s.canceled_at && s.starts_at)
    .map((s) => s.starts_at!)
    .filter((start) => {
      const on = dhakaCalendarDay(Date.parse(start));
      return on >= range.from && on <= range.to;
    })
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return starts[0] ?? event.next_session;
}

/** Home page groups. Relies on the catalogue's order: soonest first. */
export function splitByWeek<T extends Pick<EventDetail, "next_session">>(
  events: T[],
  now = Date.now(),
) {
  const lastDay = addDays(dhakaCalendarDay(now), 6);
  const soon = ({ next_session }: T) =>
    !!next_session && dhakaCalendarDay(Date.parse(next_session)) <= lastDay;
  return {
    week: events.filter(soon),
    later: events.filter((event) => !soon(event)),
  };
}
