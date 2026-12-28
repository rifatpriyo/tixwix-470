import { addDays } from "@/lib/catalogue";
import { dhakaInput } from "@/lib/events";

/** What a period added up to. Every number is a sum over the same rows: see
    ReportRow. Money is in paisas. */
export type Figures = {
  sold: number;
  /** Ticket prices. */
  gross_minor: number;
  discount_minor: number;
  /** Ticket prices less discounts. */
  paid_minor: number;
  /** Tickets, not requests. */
  refunded: number;
  /** Positive. */
  refunded_minor: number;
  /** Paid less refunded. Negative when more went back than came in. */
  net_minor: number;
  attended: number;
};

/** How full one session is at this moment. sold + held + remaining = capacity. */
export type SessionNow = {
  capacity: number;
  sold: number;
  held: number;
  remaining: number;
  /** Part of sold. */
  refund_pending: number;
  attended: number;
};

export type HostReport = {
  event_id: string | null;
  session_id: string | null;
  /** Dhaka calendar days, both included. */
  from: string;
  to: string;
  generated_at: string;
  totals: Figures;
  /** Only days on which something happened. */
  days: (Figures & { day: string })[];
  /** When no event is chosen. */
  events: (Figures & { id: string; title: string })[] | null;
  /** When one is. */
  categories: (Figures & { id: string; name: string })[] | null;
  /** A session without a row in the period has no figures. */
  sessions:
    | (Partial<Figures> & {
        id: string;
        starts_at: string;
        canceled_at: string | null;
        now: SessionNow;
      })[]
    | null;
  /** Asked for and not decided yet. In no total. */
  open_refunds: { tickets: number; amount_minor: number };
  /** What the filters offer. Only the chosen event has sessions. */
  choices: {
    id: string;
    title: string;
    sessions:
      { id: string; starts_at: string; canceled_at: string | null }[] | null;
  }[];
};

/** Something that happened to one ticket. */
export type ReportRow = {
  at: string;
  kind: "sale" | "refund" | "check_in";
  event_title: string;
  starts_at: string | null;
  category_name: string;
  label: string;
  admission_number: number;
  /** Sales only. */
  price_minor: number | null;
  discount_minor: number | null;
  /** A sale is positive, a refund negative and a visit 0. */
  amount_minor: number;
};

// ---- Periods ----

export type Period = { from: string; to: string };
const day = 86_400_000;
/** The most days a period can have. host_report refuses more. */
export const longestPeriod = 366;
/** How many calendar days a period has: both ends count. */
export const daysIn = ({ from, to }: Period) =>
  (Date.parse(to) - Date.parse(from)) / day + 1;
const lastDays = (today: string, days: number): Period => ({
  from: addDays(today, 1 - days),
  to: today,
});
/** What a report is about when nobody says: the last 30 days, with today. */
export const usualPeriod = (today: string) => lastDays(today, 30);
export const readyPeriods = (today: string): (Period & { name: string })[] => [
  ...[7, 30, 90, 365].map((days) => ({
    name: `Last ${days} days`,
    ...lastDays(today, days),
  })),
  { name: "This month", from: `${today.slice(0, 8)}01`, to: today },
];

/** "1 to 25 December 2026". A day or a month is not said twice. */
export function periodName({ from, to }: Period) {
  const parts = (date: string) => [
    String(Number(date.slice(8))),
    monthNames[Number(date.slice(5, 7)) - 1],
    date.slice(0, 4),
  ];
  const [start, end] = [parts(from), parts(to)];
  if (from === to) return end.join(" ");
  const same = start[2] !== end[2] ? 3 : start[1] !== end[1] ? 2 : 1;
  return `${start.slice(0, same).join(" ")} to ${end.join(" ")}`;
}
export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export type Step = "day" | "week" | "month";
export type Group = Period & { sold: number; net_minor: number };
/** One bar for each day, week or month. Days on which nothing happened are
    filled in, and the first and the last group can be shorter than the others. */
export function groupDays(
  days: HostReport["days"],
  period: Period,
): { step: Step; groups: Group[] } {
  const length = daysIn(period);
  const step: Step = length <= 31 ? "day" : length <= 183 ? "week" : "month";
  const found = new Map(days.map((figures) => [figures.day, figures]));
  const groups: Group[] = [];
  for (let date = period.from; date <= period.to; date = addDays(date, 1)) {
    const starts =
      step === "day" ||
      (step === "week"
        ? new Date(date).getUTCDay() === 1
        : date.endsWith("-01"));
    if (starts || !groups.length)
      groups.push({ from: date, to: date, sold: 0, net_minor: 0 });
    const group = groups[groups.length - 1];
    group.to = date;
    group.sold += found.get(date)?.sold ?? 0;
    group.net_minor += found.get(date)?.net_minor ?? 0;
  }
  return { step, groups };
}

// ---- On the page ----

const grouped = (whole: number) =>
  String(whole).replace(/\B(?=(\d{3})+$)/g, ",");
export const count = (number: number) => grouped(number);
/** "1,234.50", or "−1,234.50" with a real minus sign, which screen readers say.
    Always with two decimals, so that a column lines up. */
export function amount(minor: number) {
  const paisas = Math.abs(minor);
  return `${minor < 0 ? "−" : ""}${grouped(Math.floor(paisas / 100))}.${String(paisas % 100).padStart(2, "0")}`;
}
/** "BDT 1,234.50" for a sentence or a large figure. A whole sum has no decimals,
    and no line breaks after "BDT". */
export const taka = (minor: number) =>
  `BDT\u00a0${amount(minor).replace(/\.00$/, "")}`;
export const tickets = (number: number) =>
  `${count(number)} ${number === 1 ? "ticket" : "tickets"}`;

/** "21 to 27 December 2026", or "December 2026" when the month is whole. */
export function groupName(step: Step, { from, to }: Period) {
  const whole =
    step === "month" && from.endsWith("-01") && addDays(to, 1).endsWith("-01");
  return whole
    ? `${monthNames[Number(from.slice(5, 7)) - 1]} ${from.slice(0, 4)}`
    : periodName({ from, to });
}
/** "21 Dec" or "Dec 2026", under a bar. */
export function groupLabel(step: Step, { from }: Period) {
  const month = monthNames[Number(from.slice(5, 7)) - 1].slice(0, 3);
  return step === "month"
    ? `${month} ${from.slice(0, 4)}`
    : `${Number(from.slice(8))} ${month}`;
}
/** Three or four round numbers beside the bars, zero among them, highest first.
    `unit` is the smallest step that makes sense: one ticket, or one taka. */
export function chartScale(values: number[], unit: number) {
  const above = Math.max(0, ...values);
  const below = Math.max(0, ...values.map((value) => -value));
  for (let power = unit; ; power *= 10)
    for (const step of [power, power * 2, power * 5]) {
      let up = Math.ceil(above / step);
      let down = Math.ceil(below / step);
      if (up + down > 3) continue;
      // One step alone would leave two labels.
      if (up + down < 2) {
        if (down) down = 2;
        else up = 2;
      }
      return Array.from({ length: up + down + 1 }, (_, n) => (up - n) * step);
    }
}

// ---- The file ----

/** The most rows that one file holds. */
export const exportLimit = 100_000;
/** How many things happened, which is how many lines the file will have. */
export const rowCount = ({ sold, refunded, attended }: Figures) =>
  sold + refunded + attended;

/** "-1234.50" from whole paisas, without any rounding on the way. */
export function plainMoney(minor: number) {
  const paisas = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.floor(paisas / 100)}.${String(paisas % 100).padStart(2, "0")}`;
}
/** A spreadsheet runs a text that starts like a formula. An apostrophe before it
    keeps it a text. Never use this for numbers: -500.00 has to stay one. */
export const textCell = (text: string) =>
  `"${(/^\s*[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
export const whenCell = (value: string | null) =>
  textCell(value ? dhakaInput(value).replace("T", " ") : "");
/** Lines of cells as a file. Excel reads Bangla only after a byte order mark. */
export const csvFile = (columns: string[], lines: string[][]) =>
  `\uFEFF${[columns.map(textCell), ...lines, []].map((line) => line.join(",")).join("\r\n")}`;
const kinds = { sale: "Sale", refund: "Refund", check_in: "Check-in" };
const columns = [
  "When (Asia/Dhaka)",
  "What",
  "Event",
  "Session (Asia/Dhaka)",
  "Ticket type",
  "Seat or ticket",
  "Ticket price (BDT)",
  "Discount (BDT)",
  "Amount (BDT)",
];
/** The rows as a CSV file for spreadsheets. It has no line with a total: a
    total in the column would be added up once more. */
export function reportFile(rows: ReportRow[]) {
  const amount = (minor: number | null) =>
    minor === null ? "" : plainMoney(minor);
  const lines = rows.map((row) => [
    whenCell(row.at),
    textCell(kinds[row.kind]),
    textCell(row.event_title),
    whenCell(row.starts_at),
    textCell(row.category_name),
    // A ticket without a seat has the name of its type as its label.
    textCell(
      row.label === row.category_name
        ? `Admission ${row.admission_number}`
        : row.label,
    ),
    amount(row.price_minor),
    amount(row.discount_minor),
    amount(row.amount_minor),
  ]);
  return csvFile(columns, lines);
}
export const reportFileName = ({ from, to }: Period) =>
  `tixwix-${from}-to-${to}.csv`;

/** The address of a report, or of its file. */
export function reportHref(
  { event, session, from, to }: ReportChoice,
  path = "/host/reports",
) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ event, session, from, to }))
    if (value) query.set(name, value);
  return query.size ? `${path}?${query}` : path;
}
export type ReportChoice = {
  [name in "event" | "session" | "from" | "to"]?: string | null;
};
