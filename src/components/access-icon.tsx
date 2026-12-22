import type { SVGProps } from "react";
import { accessMark } from "@/lib/access-mark";

/** Marks an accessible seat. Decoration: the words stand beside it or in the
    name of the control. */
export function AccessIcon(props: SVGProps<SVGSVGElement>) {
  const { x, y, r } = accessMark.head;
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <circle cx={x} cy={y} r={r} fill="currentColor" stroke="none" />
      <path d={accessMark.lines} />
    </svg>
  );
}
