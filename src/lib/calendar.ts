import { venueName, type EventDetail } from "@/lib/events";

const stamp = (value: string) =>
  new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
const escape = (text: string) =>
  text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** RFC 5545 allows 75 bytes a line. Bangla letters take three bytes each, so
    count bytes and never cut inside a character. */
function fold(line: string) {
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (size + bytes > 74) {
      parts.push(part);
      part = "";
      size = 0;
    }
    part += character;
    size += bytes;
  }
  return [...parts, part].join("\r\n ");
}

/** One session as an iCalendar file. */
export function calendarFile(
  event: EventDetail,
  session: { id: string; starts_at: string; ends_at: string },
  url: string,
) {
  const { venue } = event;
  const place = venue && [venueName(venue), venue.address, venue.city];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TixWix//Events//EN",
    "BEGIN:VEVENT",
    `UID:${session.id}@tixwix`,
    `DTSTAMP:${stamp(event.updated_at)}`,
    `DTSTART:${stamp(session.starts_at)}`,
    `DTEND:${stamp(session.ends_at)}`,
    `SUMMARY:${escape(event.title)}`,
    ...(place ? [`LOCATION:${escape(place.filter(Boolean).join(", "))}`] : []),
    `DESCRIPTION:${escape(`Organized by ${event.organizer_name}\n${url}`)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
