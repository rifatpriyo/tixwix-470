import { Checkbox } from "@/components/ui/checkbox";
import { RecordTable } from "@/components/ui/record-table";
import {
  amount,
  chartScale,
  count,
  groupDays,
  groupLabel,
  groupName,
  periodName,
  taka,
  tickets,
  type Group,
  type HostReport,
  type Step,
} from "@/lib/reports";
import { cn } from "@/lib/utils";

const kinds = {
  net: {
    name: "Net sales",
    // Nobody pays less than one taka, so the axis has no smaller step.
    unit: 100,
    of: (group: Group) => group.net_minor,
    say: taka,
    label: (value: number, long: boolean) =>
      long ? `${value / 100_000_000}M` : count(value / 100),
    nothing: "Net sales are BDT 0 throughout this period.",
  },
  sold: {
    name: "Tickets sold",
    unit: 1,
    of: (group: Group) => group.sold,
    say: tickets,
    label: (value: number) => count(value),
    nothing: "No ticket was sold in this period.",
  },
};
type Kind = (typeof kinds)[keyof typeof kinds];

function Bars({
  kind,
  step,
  groups,
  period,
}: {
  kind: Kind;
  step: Step;
  groups: Group[];
  period: string;
}) {
  const values = groups.map(kind.of);
  if (values.every((value) => !value))
    return <p className="py-6 text-muted-foreground">{kind.nothing}</p>;
  const ticks = chartScale(values, kind.unit);
  const [top, bottom] = [ticks[0], ticks[ticks.length - 1]];
  const height = (value: number) => `${(100 * value) / (top - bottom)}%`;
  const best = groups[values.indexOf(Math.max(...values))];
  const every = Math.ceil(groups.length / 5);
  const summary = `${kind.name} for each ${step}, ${period}. ${kind.say(values.reduce((sum, value) => sum + value, 0))} in all. ${
    kind.of(best) > 0
      ? `The best ${step} was ${groupName(step, best)}, with ${kind.say(kind.of(best))}.`
      : `No ${step} was above zero.`
  }`;
  return (
    <div role="img" aria-label={summary} className="flex gap-3 pt-3 pb-8">
      {/* The labels take the width of the longest one. */}
      <div className="grid text-right text-xs text-muted-foreground tabular-nums">
        {ticks.map((tick) => (
          <span
            key={tick}
            className="col-start-1 row-start-1 h-0 leading-0"
            style={{
              marginTop: `calc(13rem * ${(top - tick) / (top - bottom)})`,
            }}
          >
            {kind.label(tick, top >= 100_000_000).replace("-", "−")}
          </span>
        ))}
      </div>
      <div className="relative h-52 min-w-0 flex-1">
        {ticks.map((tick) => (
          <span
            key={tick}
            className={cn(
              "absolute inset-x-0 border-t",
              !tick && "border-input",
            )}
            style={{ top: height(top - tick) }}
          />
        ))}
        <div className="absolute inset-0 flex">
          {groups.map((group, index) => {
            const value = kind.of(group);
            return (
              <div
                key={group.from}
                className="group/bar relative min-w-0 flex-1 rounded-sm hover:bg-accent/60"
              >
                {value !== 0 && (
                  <span
                    className="chart-bar"
                    data-below={value < 0 || undefined}
                    style={{
                      // A small sum beside a large one is still there to see.
                      height: `max(2px, ${height(Math.abs(value))})`,
                      [value < 0 ? "top" : "bottom"]: height(
                        value < 0 ? top : -bottom,
                      ),
                    }}
                  />
                )}
                <span
                  className={cn(
                    "pointer-events-none invisible absolute bottom-full z-10 mb-1 rounded-md border bg-popover px-3 py-2 text-left text-xs whitespace-nowrap shadow-raised group-hover/bar:visible",
                    index < groups.length / 2 ? "left-0" : "right-0",
                  )}
                >
                  <strong className="block text-sm">{kind.say(value)}</strong>
                  {groupName(step, group)}
                </span>
                {index % every === 0 && (
                  <span
                    className={cn(
                      "absolute top-full mt-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums",
                      // The last one would stand out over the edge.
                      index && index === groups.length - 1
                        ? "right-0"
                        : "left-1/2 -translate-x-1/2",
                    )}
                  >
                    {groupLabel(step, group)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** What was sold over time. Everything works without JavaScript: two radio
    buttons choose which of the two charts is there. */
export function ReportChart({ report }: { report: HostReport }) {
  const { step, groups } = groupDays(report.days, report);
  const period = periodName(report);
  return (
    <section aria-labelledby="over-time" className="group/chart mt-12">
      <h2 id="over-time" className="text-2xl">
        {
          { day: "Day by day", week: "Week by week", month: "Month by month" }[
            step
          ]
        }
      </h2>
      <fieldset className="mt-2 flex flex-wrap gap-x-6">
        <legend className="sr-only">What the chart shows</legend>
        {(["net", "sold"] as const).map((name) => (
          <label
            key={name}
            className="flex min-h-11 items-center gap-2.5 text-sm font-medium"
          >
            <Checkbox
              type="radio"
              name="chart"
              value={name}
              defaultChecked={name === "net"}
            />
            {kinds[name].name}
            {name === "net" && " (BDT)"}
          </label>
        ))}
      </fieldset>
      {(["net", "sold"] as const).map((name) => (
        <div
          key={name}
          data-chart={name}
          className={
            name === "net"
              ? "group-has-[[value=sold]:checked]/chart:hidden"
              : "hidden group-has-[[value=sold]:checked]/chart:block"
          }
        >
          <Bars
            kind={kinds[name]}
            step={step}
            groups={groups}
            period={period}
          />
        </div>
      ))}
      <details className="mt-1">
        <summary className="text-link inline-flex min-h-11 items-center text-sm">
          Show as table
        </summary>
        <div className="pt-2">
          <RecordTable
            label={`Net sales and tickets sold for each ${step}`}
            rows={groups}
            rowKey={({ from }) => from}
            total={{
              from: "",
              to: "",
              sold: report.totals.sold,
              net_minor: report.totals.net_minor,
            }}
            columns={[
              {
                name: { day: "Day", week: "Week", month: "Month" }[step],
                cell: (group) =>
                  group.from ? groupName(step, group) : "Whole period",
              },
              {
                name: "Tickets sold",
                end: true,
                cell: ({ sold }) => count(sold),
              },
              {
                name: "Net sales (BDT)",
                end: true,
                cell: ({ net_minor }) => amount(net_minor),
              },
            ]}
          />
        </div>
      </details>
    </section>
  );
}
