"use client";

import type { Ref } from "react";
import type { Layout, Point } from "@/lib/hall/layout";
import { field } from "@/lib/hall/stadium/bowl";
import { planBlocks } from "@/lib/hall/stadium/cameras";
import { cn } from "@/lib/utils";

const corner = 14;
const sides = [
  "on one long side",
  "opposite, on the other long side",
  "behind one goal",
  "behind the other goal",
];
const listed = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : names[0];
/** "West A and West B are on one long side, East A is opposite, …" */
export function standsInWords({ stadium }: Layout) {
  const stands = new Map<string, string[]>();
  for (const { name, side, tier } of stadium!.blocks) {
    const where = `${sides[side] ?? "in a corner"}${tier ? ", one tier up" : ""}`;
    stands.set(where, [...(stands.get(where) ?? []), name]);
  }
  return `${[...stands]
    .map(
      ([where, names]) =>
        `${listed(names)} ${names.length > 1 ? "stand" : "stands"} ${where}`,
    )
    .join("; ")}. The other stands are not sold here.`;
}

/** The stadium from above: the pitch, the three tiers and our stands in the
    colours of their prices. Only for the eye and the mouse, because buttons
    with the same names stand beside it. */
export function StadiumPlan({
  layout,
  colorOf,
  chosen = [],
  current,
  camera,
  onStand,
  className,
}: {
  layout: Layout;
  /** The colour of a section. */
  colorOf: (section: string) => string | undefined;
  /** Where the chosen seats are. */
  chosen?: Point[];
  /** The section that the camera is at. */
  current?: string;
  /** Moves with the camera of the 3D stadium. */
  camera?: Ref<SVGGElement>;
  onStand?: (section: string) => void;
  className?: string;
}) {
  const bowl = layout.stadium!;
  const [lower, middle] = bowl.tiers;
  // Nothing of ours is in the highest tier, so it is only an edge here.
  const reach = corner + middle.end + 7;
  const [x, z] = [bowl.a + reach, bowl.b + reach];
  const ring = (offset: number) => {
    const [w, h] = [bowl.a + corner + offset, bowl.b + corner + offset];
    return {
      x: -w,
      y: -h,
      width: w * 2,
      height: h * 2,
      rx: corner + offset,
    };
  };
  return (
    <svg
      aria-hidden
      viewBox={`${-x} ${-z} ${x * 2} ${z * 2}`}
      className={cn("block", className)}
      strokeWidth={0.8}
    >
      {[middle.end, lower.end].map((offset) => (
        <rect
          key={offset}
          {...ring(offset)}
          className="fill-secondary stroke-border"
        />
      ))}
      <rect {...ring(lower.front)} className="fill-background stroke-input" />
      <g className="fill-success-soft stroke-success-soft-foreground">
        <rect
          x={-field.x}
          y={-field.z}
          width={field.x * 2}
          height={field.z * 2}
        />
        <path d={`M0 ${-field.z}V${field.z}`} />
        <circle r={9.15} />
      </g>
      {planBlocks(bowl).map(({ name, points }) => (
        <path
          key={name}
          d={`M${points.map((p) => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join("L")}Z`}
          className={cn(
            onStand && "cursor-pointer hover:opacity-80",
            current === name && "stroke-foreground",
          )}
          style={{
            fill: colorOf(name),
            stroke: current === name ? undefined : colorOf(name),
          }}
          strokeWidth={2}
          onClick={onStand && (() => onStand(name))}
        />
      ))}
      {chosen.map((at, index) => (
        <circle
          key={index}
          cx={at.x}
          cy={at.z}
          r={2.2}
          className="pointer-events-none fill-primary stroke-background"
        />
      ))}
      {camera && (
        <g ref={camera} className="pointer-events-none fill-foreground">
          <path d="M0 0L-13 -26H13Z" opacity={0.28} />
          <circle r={3.4} className="stroke-background" />
        </g>
      )}
    </svg>
  );
}
/** Where the camera goes on the plan, kept inside its edge. */
export function placeCamera(
  mark: SVGGElement | null,
  { stadium }: Layout,
  { eye, yaw }: { eye: Point; yaw: number },
) {
  const keep = (value: number, most: number) =>
    Math.min(most, Math.max(-most, value)).toFixed(1);
  const { a, b, tiers } = stadium!;
  const reach = corner + tiers[1].end + 3;
  mark?.setAttribute(
    "transform",
    `translate(${keep(eye.x, a + reach)} ${keep(eye.z, b + reach)}) rotate(${((-yaw * 180) / Math.PI).toFixed(1)})`,
  );
}
