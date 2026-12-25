import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ context: vi.fn(), rpc: vi.fn() }));
vi.mock("@/services/context", () => ({ requestContext: mocks.context }));

import { hostReport, hostReportFile } from "@/controllers/reports";
import { readReportAddress } from "@/lib/report-schemas";
import {
  amount,
  chartScale,
  daysIn,
  exportLimit,
  groupDays,
  groupLabel,
  groupName,
  periodName,
  plainMoney,
  readyPeriods,
  reportFile,
  reportHref,
  taka,
  tickets,
  usualPeriod,
  type Figures,
  type HostReport,
  type ReportRow,
} from "@/lib/reports";
import { readCsv, sumOf } from "../support/csv";

const id = (n: number) =>
  `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const figures = (more: Partial<Figures> = {}): Figures => ({
  sold: 0,
  gross_minor: 0,
  discount_minor: 0,
  paid_minor: 0,
  refunded: 0,
  refunded_minor: 0,
  net_minor: 0,
  attended: 0,
  ...more,
});
const sale: ReportRow = {
  at: "2026-12-10T18:30:00+00:00",
  kind: "sale",
  event_title: "Two Storeys High",
  starts_at: "2027-02-01T13:00:00+00:00",
  category_name: "Balcony seat",
  label: "Balcony A10",
  admission_number: 1,
  price_minor: 50000,
  discount_minor: 5,
  amount_minor: 49995,
};
const report: HostReport = {
  event_id: null,
  session_id: null,
  from: "2026-12-01",
  to: "2026-12-25",
  generated_at: "2026-12-25T06:00:00+00:00",
  totals: figures({ sold: 1 }),
  days: [],
  events: [],
  categories: null,
  sessions: null,
  open_refunds: { tickets: 0, amount_minor: 0 },
  choices: [],
};

describe("periods", () => {
  it("offers ready-made ones that end today", () => {
    expect(readyPeriods("2026-12-25")).toEqual([
      { name: "Last 7 days", from: "2026-12-19", to: "2026-12-25" },
      { name: "Last 30 days", from: "2026-11-26", to: "2026-12-25" },
      { name: "Last 90 days", from: "2026-09-27", to: "2026-12-25" },
      { name: "Last 365 days", from: "2025-12-26", to: "2026-12-25" },
      { name: "This month", from: "2026-12-01", to: "2026-12-25" },
    ]);
    expect(usualPeriod("2026-01-05")).toEqual({
      from: "2025-12-07",
      to: "2026-01-05",
    });
  });
  it("says a month or a year only once", () => {
    const name = (from: string, to: string) => periodName({ from, to });
    expect(name("2026-12-01", "2026-12-25")).toBe("1 to 25 December 2026");
    expect(name("2026-11-26", "2026-12-25")).toBe(
      "26 November to 25 December 2026",
    );
    expect(name("2025-12-26", "2026-01-02")).toBe(
      "26 December 2025 to 2 January 2026",
    );
    expect(name("2028-02-29", "2028-02-29")).toBe("29 February 2028");
    // The same day and month a year apart.
    expect(name("2026-12-01", "2027-12-01")).toBe(
      "1 December 2026 to 1 December 2027",
    );
  });
  it("groups by day, week or month, and leaves no day out", () => {
    const cases = [
      ["2026-12-01", "2026-12-01", "day", 1],
      ["2026-12-01", "2026-12-31", "day", 31],
      // 32 days from a Tuesday: 6 days, then weeks from Monday.
      ["2026-12-01", "2027-01-01", "week", 5],
      ["2026-07-01", "2026-12-30", "week", 27],
      ["2026-07-01", "2026-12-31", "month", 6],
      ["2028-01-01", "2028-12-31", "month", 12],
      ["2027-12-31", "2028-12-30", "month", 13],
    ] as const;
    expect(cases.map(([from, to]) => daysIn({ from, to }))).toEqual([
      1, 31, 32, 183, 184, 366, 366,
    ]);
    for (const [from, to, step, count] of cases) {
      const answer = groupDays([], { from, to });
      expect([from, answer.step, answer.groups.length]).toEqual([
        from,
        step,
        count,
      ]);
      // They join up, from the first day to the last one.
      expect(answer.groups[0].from).toBe(from);
      expect(answer.groups.at(-1)!.to).toBe(to);
      expect(answer.groups.reduce((sum, g) => sum + daysIn(g), 0)).toBe(
        daysIn({ from, to }),
      );
      for (const [i, group] of answer.groups.entries())
        if (i && step === "week")
          expect(new Date(group.from).getUTCDay()).toBe(1);
        else if (i && step === "month") expect(group.from).toMatch(/-01$/);
    }
  });
  it("adds the days of a group up, also below zero", () => {
    const { groups } = groupDays(
      [
        { day: "2028-02-28", ...figures({ sold: 2, net_minor: 100 }) },
        { day: "2028-02-29", ...figures({ sold: 1, net_minor: -350 }) },
        { day: "2028-03-01", ...figures({ sold: 4, net_minor: 7 }) },
      ],
      { from: "2028-01-01", to: "2028-12-31" },
    );
    expect(groups[1]).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
      sold: 3,
      net_minor: -250,
    });
    expect(groups[2]).toMatchObject({ sold: 4, net_minor: 7 });
    expect(groups[3]).toMatchObject({ sold: 0, net_minor: 0 });
  });
  it("keeps only what is chosen in an address", () => {
    expect(reportHref({})).toBe("/host/reports");
    expect(reportHref({ event: null, session: null, ...report })).toBe(
      "/host/reports?from=2026-12-01&to=2026-12-25",
    );
    expect(reportHref({ event: "a", session: "b" }, "/file")).toBe(
      "/file?event=a&session=b",
    );
  });
});

describe("the page", () => {
  it("writes money so that a column lines up, and a sentence reads well", () => {
    expect([0, 5, 50000, 123456750, -50000, -123456750].map(amount)).toEqual([
      "0.00",
      "0.05",
      "500.00",
      "1,234,567.50",
      "−500.00",
      "−1,234,567.50",
    ]);
    // The space in it does not break.
    expect([0, 50000, 123456750, -50000].map(taka)).toEqual([
      "BDT\u00a00",
      "BDT\u00a0500",
      "BDT\u00a01,234,567.50",
      "BDT\u00a0−500",
    ]);
    expect([0, 1, 1200].map(tickets)).toEqual([
      "0 tickets",
      "1 ticket",
      "1,200 tickets",
    ]);
  });

  it("names a group by its days, or by its month when that is whole", () => {
    const december = { from: "2026-12-01", to: "2026-12-31" };
    expect(groupName("month", december)).toBe("December 2026");
    expect(groupName("month", { ...december, to: "2026-12-25" })).toBe(
      "1 to 25 December 2026",
    );
    expect(groupName("week", { from: "2026-12-28", to: "2027-01-03" })).toBe(
      "28 December 2026 to 3 January 2027",
    );
    expect(groupLabel("month", december)).toBe("Dec 2026");
    expect(groupLabel("week", december)).toBe("1 Dec");
  });

  it("puts three or four round numbers beside the bars, with zero", () => {
    expect(chartScale([0, 3, 10], 1)).toEqual([10, 5, 0]);
    expect(chartScale([1], 1)).toEqual([2, 1, 0]);
    expect(chartScale([135000], 100)).toEqual([150000, 100000, 50000, 0]);
    expect(chartScale([-45000, 20000], 100)).toEqual([50000, 0, -50000]);
    expect(chartScale([-1], 1)).toEqual([0, -1, -2]);
    // Whatever the numbers are, every bar fits and the steps are even.
    for (let n = 1; n < 3000; n = Math.ceil(n * 1.3))
      for (const values of [[n], [-n], [n, -1], [n, -n], [1, -n]]) {
        const ticks = chartScale(values, 1);
        expect(ticks.length).toBeGreaterThanOrEqual(3);
        expect(ticks.length).toBeLessThanOrEqual(4);
        expect(ticks).toContain(0);
        expect(ticks[0]).toBeGreaterThanOrEqual(Math.max(...values));
        expect(ticks.at(-1)).toBeLessThanOrEqual(Math.min(...values));
        expect(
          new Set(ticks.slice(1).map((tick, i) => ticks[i] - tick)).size,
        ).toBe(1);
      }
  });

  it("reads an old or a wrong address without an error page", () => {
    const usual = { event: null, session: null, from: null, to: null };
    const read = (params: Record<string, unknown>) => readReportAddress(params);
    expect(read({})).toEqual({ query: usual, corrected: false });
    expect(
      read({
        event: id(1),
        session: id(2),
        from: "2026-12-01",
        to: "2026-12-02",
      }),
    ).toEqual({
      query: {
        event: id(1),
        session: id(2),
        from: "2026-12-01",
        to: "2026-12-02",
      },
      corrected: false,
    });
    for (const dates of [
      { from: "2026-12-02", to: "2026-12-01" },
      { from: "2025-01-01", to: "2026-12-01" },
      { from: "2026-12-01" },
      { from: "yesterday", to: "today" },
      { from: "2026-02-30", to: "2026-03-01" },
      { from: ["2026-12-01", "2026-12-02"], to: "2026-12-03" },
    ])
      expect(read({ event: id(1), ...dates })).toEqual({
        query: { ...usual, event: id(1) },
        corrected: true,
      });
    // A session means nothing without its event, and a wrong one is left out.
    expect(read({ session: id(2) })?.query).toEqual(usual);
    expect(read({ event: id(1), session: "x" })?.query.session).toBeNull();
    // This is no event, so it is a 404.
    expect(read({ event: "x" })).toBeNull();
    expect(read({ event: [id(1), id(2)] })).toBeNull();
  });
});

describe("the file", () => {
  it("writes money from whole paisas", () => {
    expect(
      [0, 5, 100, 49995, -5, -50000, 123456750, 2_000_000_000_001].map(
        plainMoney,
      ),
    ).toEqual([
      "0.00",
      "0.05",
      "1.00",
      "499.95",
      "-0.05",
      "-500.00",
      "1234567.50",
      "20000000000.01",
    ]);
  });
  it("is what Excel expects, in Dhaka time", () => {
    const file = reportFile([
      sale,
      {
        ...sale,
        kind: "refund",
        price_minor: null,
        discount_minor: null,
        amount_minor: -50000,
        starts_at: null,
      },
      {
        ...sale,
        kind: "check_in",
        label: "Standing",
        category_name: "Standing",
        admission_number: 2,
        price_minor: null,
        discount_minor: null,
        amount_minor: 0,
      },
    ]);
    expect(file.split("\r\n")).toEqual([
      '\uFEFF"When (Asia/Dhaka)","What","Event","Session (Asia/Dhaka)","Ticket type","Seat or ticket","Ticket price (BDT)","Discount (BDT)","Amount (BDT)"',
      '"2026-12-11 00:30","Sale","Two Storeys High","2027-02-01 19:00","Balcony seat","Balcony A10",500.00,0.05,499.95',
      '"2026-12-11 00:30","Refund","Two Storeys High","","Balcony seat","Balcony A10",,,-500.00',
      '"2026-12-11 00:30","Check-in","Two Storeys High","2027-02-01 19:00","Standing","Admission 2",,,0.00',
      "",
    ]);
    expect(sumOf(readCsv(file), "Amount (BDT)")).toBe(-5);
    expect(readCsv(reportFile([]))).toEqual([]);
  });
  it("never lets a title run as a formula, and keeps it readable", () => {
    const titles = {
      "=1+1": "'=1+1",
      "+880": "'+880",
      "-1": "'-1",
      "@SUM(A1)": "'@SUM(A1)",
      "\t=1+1": "'\t=1+1",
      "\r\n=1+1": "'\r\n=1+1",
      " =1+1": "' =1+1",
      '=HYPERLINK("https://bad.test","x")':
        '\'=HYPERLINK("https://bad.test","x")',
      'He said "go",\nand left': 'He said "go",\nand left',
      "ঢাকার রাত": "ঢাকার রাত",
      "A = B": "A = B",
    };
    const rows = readCsv(
      reportFile(
        Object.keys(titles).map((title) => ({
          ...sale,
          event_title: title,
          category_name: title,
          label: `${title}!`,
        })),
      ),
    );
    expect(rows.map((row) => row.Event)).toEqual(Object.values(titles));
    expect(rows.map((row) => row["Ticket type"])).toEqual(
      Object.values(titles),
    );
    for (const row of rows)
      expect(row["Seat or ticket"]).not.toMatch(/^\s*[=+\-@]/);
  });
});

describe("the requests (mocked Supabase RPCs)", () => {
  const origin = "https://tixwix.example";
  const get = (query = "", controller = hostReport) =>
    controller(new Request(`${origin}/api/host/reports${query}`));
  const file = (query = "") => get(query, hostReportFile);
  const as = (...roles: string[]) =>
    mocks.context.mockResolvedValue({
      viewer: { id: "somebody", roles },
      db: { rpc: mocks.rpc },
    });
  /** What the database answers: a report, and pages of rows. */
  const answers = (totals: Partial<Figures>, ...pages: ReportRow[][]) =>
    mocks.rpc.mockImplementation(async (name: string, { p_page }) => ({
      error: null,
      data:
        name === "host_report"
          ? { ...report, totals: figures(totals) }
          : pages[p_page - 1],
    }));
  const refuse = (code: string, message = "") =>
    mocks.rpc.mockResolvedValue({ data: null, error: { code, message } });
  const row = (n: number): ReportRow => ({ ...sale, admission_number: n });
  const rows = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => row(from + i));

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: Date.parse("2026-12-25T19:00:00Z") });
    as("customer", "host");
    answers({ sold: 1 }, [sale]);
  });
  afterEach(() => vi.useRealTimers());

  it("answers about the last 30 Dhaka days when no dates are given", async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie, Authorization");
    expect(await response.json()).toEqual({
      report: { ...report, totals: figures({ sold: 1 }) },
    });
    // It is 1:00 on the 26th in Dhaka.
    expect(mocks.rpc.mock.calls).toEqual([
      [
        "host_report",
        {
          p_event: null,
          p_session: null,
          p_from: "2026-11-27",
          p_to: "2026-12-26",
        },
      ],
    ]);
  });
  it("reads the same four names as the page, and an empty one as nothing", async () => {
    await get(
      `?event=${id(1)}&session=${id(2)}&from=2026-12-01&to=2026-12-02&host=x`,
    );
    await get("?event=&session=&from=2026-12-01&to=2026-12-02");
    expect(mocks.rpc.mock.calls.map(([, values]) => values)).toEqual([
      {
        p_event: id(1),
        p_session: id(2),
        p_from: "2026-12-01",
        p_to: "2026-12-02",
      },
      {
        p_event: null,
        p_session: null,
        p_from: "2026-12-01",
        p_to: "2026-12-02",
      },
    ]);
  });
  it("refuses what cannot be asked, and names the field", async () => {
    for (const [query, field] of [
      ["?event=1", "event"],
      [`?session=${id(2)}`, "session"],
      ["?from=2026-12-01", "to"],
      ["?to=2026-12-01", "from"],
      ["?from=2026-12-02&to=2026-12-01", "to"],
      ["?from=2026-02-30&to=2026-03-01", "from"],
      ["?from=0001-01-01&to=0001-01-02", "from"],
      ["?from=2026-01-01&to=2027-01-02", "to"],
      ["?from=yesterday&to=2026-12-01", "from"],
    ])
      for (const controller of [hostReport, hostReportFile]) {
        const response = await get(query, controller);
        expect([query, response.status]).toEqual([query, 422]);
        expect(Object.keys((await response.json()).fields)).toContain(field);
      }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect((await get("?from=2026-01-01&to=2027-01-01")).status).toBe(200);
  });
  it("is only for hosts", async () => {
    for (const controller of [hostReport, hostReportFile]) {
      mocks.context.mockResolvedValueOnce(null);
      expect((await get("", controller)).status).toBe(401);
      for (const roles of [["customer"], ["customer", "admin"]]) {
        as(...roles);
        expect((await get("", controller)).status).toBe(403);
      }
      as("host");
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("passes on what the database refuses", async () => {
    for (const [error, status] of [
      ["42501", 403],
      ["P0002", 404],
      ["22023", 422],
      ["57014", 503],
    ] as const)
      for (const controller of [hostReport, hostReportFile]) {
        refuse(error, "secret detail");
        const response = await get("", controller);
        expect(response.status).toBe(status);
        expect(await response.text()).not.toContain("secret");
      }
  });
  it("says that a database without the migration is not ready", async () => {
    refuse("PGRST202");
    for (const controller of [hostReport, hostReportFile]) {
      const response = await get("", controller);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "Reports are not ready on this site yet.",
        code: "REPORTS_UNAVAILABLE",
      });
    }
  });
  it("sends a file that nobody keeps, named after its dates", async () => {
    const response = await file("?from=2026-12-01&to=2026-12-25");
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "text/csv; charset=utf-8",
      "content-disposition":
        'attachment; filename="tixwix-2026-12-01-to-2026-12-25.csv"',
      "cache-control": "private, no-store",
      vary: "Cookie, Authorization",
      "x-content-type-options": "nosniff",
    });
    // Response.text() takes the byte order mark away, so look at the bytes.
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(readCsv(new TextDecoder().decode(bytes))).toHaveLength(1);
  });
  it("joins pages without repeating the row between them", async () => {
    answers({ sold: 5002 }, rows(0, 5001), rows(5000, 2));
    const lines = readCsv(await (await file()).text());
    expect(lines).toHaveLength(5002);
    expect(new Set(lines.map((line) => line["Seat or ticket"])).size).toBe(1);
    // Something was written before the page break in the meantime.
    answers({ sold: 5002 }, rows(0, 5001), rows(4999, 3));
    const response = await file();
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("CHANGED");
  });
  it("asks for a shorter period above 100,000 rows, before reading them", async () => {
    answers({ sold: exportLimit - 1, refunded: 1, attended: 1 });
    const response = await file();
    expect(response.status).toBe(422);
    expect((await response.json()).error).toBe(
      "Choose a shorter period to export.",
    );
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});
