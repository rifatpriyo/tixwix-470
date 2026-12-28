import { StadiumPlan } from "@/components/stadium-plan";
import type { RoomKind } from "@/lib/hall/kinds";
import { layoutStadium } from "@/lib/hall/stadium/bowl";
import { clothFor } from "@/lib/hall/palette";
import { seatPlan } from "@/lib/seat-map";
import { seatsOf, type PlannedSection } from "@/lib/seating";

/** A line for each row, broken where an aisle is. */
function drawing(sections: PlannedSection[]) {
  const hall = seatsOf({ prices: [], sections });
  const { bands, width } = seatPlan(hall.seats, hall.sections);
  const lines: { key: string; path: string; balcony: boolean }[] = [];
  let y = 3;
  bands.forEach(({ level, rows }, index) => {
    if (index) y += level === bands[index - 1].level ? 1 : 2.4;
    for (const { key, seats } of rows) {
      y += 1.3;
      let path = "";
      seats.forEach(({ x }, at) => {
        const apart = (next?: { x: number }) =>
          !next || Math.abs(next.x - x) > 1.2;
        if (apart(seats[at - 1]))
          path += `M${(x - 0.35).toFixed(1)} ${y.toFixed(1)}`;
        if (apart(seats[at + 1])) path += `H${(x + 0.35).toFixed(1)}`;
      });
      lines.push({ key, path, balcony: level === "balcony" });
    }
  });
  return {
    lines,
    width: Math.max(24, width + 2),
    height: Math.max(18, y + 1.5),
  };
}

/** A small drawing of a hall from above. The bar at the top is the stage. */
export function HallSketch({
  sections,
  room,
}: {
  sections: PlannedSection[];
  room: RoomKind;
}) {
  if (room === "sports") return <StadiumSketch sections={sections} />;
  const { lines, width, height } = drawing(sections);
  return (
    <svg
      aria-hidden
      viewBox={`${-width / 2} 0 ${width} ${height}`}
      className="h-20 w-full"
      fill="none"
      strokeWidth={0.8}
      strokeLinecap="round"
    >
      <path
        d={`M${-width / 5} 1.2H${width / 5}`}
        className="stroke-primary"
        strokeWidth={1.2}
      />
      {lines.map(({ key, path, balcony }) => (
        <path
          key={key}
          d={path}
          className={balcony ? "stroke-foreground" : "stroke-muted-foreground"}
        />
      ))}
    </svg>
  );
}
function StadiumSketch({ sections }: { sections: PlannedSection[] }) {
  const { seats, sections: known } = seatsOf({ prices: [], sections });
  const colors = clothFor(Array.from({ length: 8 }, (_, i) => String(i)));
  return (
    <StadiumPlan
      layout={layoutStadium(seats, known)}
      colorOf={(name) =>
        colors.get(
          String(sections.find((section) => section.name === name)?.price),
        )
      }
      className="h-20 w-full"
    />
  );
}
