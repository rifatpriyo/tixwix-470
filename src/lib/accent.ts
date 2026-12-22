/** Colour maths for text that sits on or near a poster. */
function channels(hex: string) {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
}
function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
function hex(hue: number, saturation: number, lightness: number) {
  const span = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - span * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** The lightest ground a poster header can have: a white poster behind the
    .poster-backdrop dimming in globals.css. Text must pass against this. */
export const posterGround = "#363c3a";

const sectors = 24;
/** The strongest colour in a poster, lightened until it reads as text on
    `ground`. Null for a poster with no real colour of its own.
    `pixels` is RGBA, as canvas and sharp give it. */
export function posterAccent(
  pixels: ArrayLike<number>,
  ground = posterGround,
): string | null {
  const bins = Array.from({ length: sectors }, () => ({ weight: 0, tint: 0 }));
  let coloured = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    if (pixels[at + 3] < 128) continue;
    const [r, g, b] = [0, 1, 2].map((offset) => pixels[at + offset] / 255);
    const high = Math.max(r, g, b);
    const low = Math.min(r, g, b);
    const range = high - low;
    const light = (high + low) / 2;
    const saturation = range / (1 - Math.abs(2 * light - 1) || 1);
    // Near-black, near-white and gray pixels have a hue, but nobody sees it.
    if (light < 0.12 || light > 0.94 || saturation < 0.25) continue;
    const sixth =
      high === r
        ? ((g - b) / range + 6) % 6
        : high === g
          ? (b - r) / range + 2
          : (r - g) / range + 4;
    const bin = bins[Math.floor((sixth / 6) * sectors) % sectors];
    const weight = saturation * range;
    bin.weight += weight;
    bin.tint += weight * saturation;
    coloured += 1;
  }
  if (coloured < pixels.length / 4 / 25) return null;
  // Neighbours count too, so a hue on the edge of a sector is not split.
  const score = (i: number) =>
    bins[i].weight +
    (bins[(i + 1) % sectors].weight +
      bins[(i + sectors - 1) % sectors].weight) /
      2;
  const best = bins.reduce((top, _, i) => (score(i) > score(top) ? i : top), 0);
  const { weight, tint } = bins[best];
  const hue = ((best + 0.5) / sectors) * 360;
  const saturation = Math.min(0.92, Math.max(0.5, weight ? tint / weight : 0));
  let lightness = 0.62;
  while (
    lightness < 0.95 &&
    contrast(hex(hue, saturation, lightness), ground) < 4.5
  )
    lightness += 0.01;
  return hex(hue, saturation, lightness);
}
