const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** Where poster `index` stands when the row is turned to `position`, which is
    a whole number at rest and a fraction while it moves. The row closes into a
    ring, so posters fade out at one end and in at the other. Distances are in
    poster widths, so the same numbers fit a phone and a wide screen. */
export function placement(index: number, position: number, count: number) {
  let offset = index - position;
  offset -= Math.round(offset / count) * count;
  const away = Math.abs(offset);
  const edge = Math.min(count / 2, 3.6);
  const angle = (offset * 19 * Math.PI) / 180;
  const opacity = clamp((edge - away) / 0.5, 0, 1);
  return {
    x: Math.sin(angle) * 3.45,
    z: (Math.cos(angle) - 1) * 3.45,
    turn: offset * 10,
    opacity: count === 1 ? 1 : opacity,
    /** How far a poster is out of the light. */
    shade: clamp(0.34 + away * 0.13, 0, 0.72) * clamp(away * 1.6, 0, 1),
    order: 100 - Math.round(away * 10),
  };
}
/** The same poster can be reached both ways round; take the short one. */
export function nearestTurn(index: number, position: number, count: number) {
  const offset = index - position;
  return position + offset - Math.round(offset / count) * count;
}
