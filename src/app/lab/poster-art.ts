/** Original artwork for the design lab, drawn in code. No text, because an SVG
    in an <img> cannot use the page's fonts, and no real people or logos. */
type Palette = [dark: string, mid: string, bright: string, pale: string];
const palettes: Palette[] = [
  ["#160a2e", "#4a1d8c", "#b06bff", "#ffd9f4"],
  ["#1c0b08", "#8a2b12", "#ff8a3d", "#ffe3b3"],
  ["#04181f", "#0b5563", "#2ec4d6", "#d8fbff"],
  ["#1a1204", "#7a5208", "#f2b632", "#fff2c9"],
  ["#1d0713", "#8c1846", "#ff5c8d", "#ffd6e0"],
  ["#061a10", "#14663c", "#45d483", "#dcffe6"],
  ["#0a1030", "#25409c", "#6f97ff", "#dde7ff"],
];
function random(seed: number) {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const times = (count: number, draw: (index: number) => string) =>
  Array.from({ length: count }, (_, index) => draw(index)).join("");

type Draw = (palette: Palette, next: () => number) => string;
const motifs: Record<string, Draw> = {
  concert: ([dark, , bright, pale], next) =>
    times(7, (i) => {
      const from = 90 + i * 104;
      const to = from + (next() - 0.5) * 520;
      return `<path d="M${from - 8} 0h16L${to + 95} 820H${to - 95}Z" fill="${i % 3 ? bright : pale}" opacity="${(0.1 + next() * 0.2).toFixed(2)}"/>`;
    }) +
    `<ellipse cx="400" cy="760" rx="330" ry="90" fill="${pale}" opacity=".55" filter="url(#soft)"/>` +
    times(34, (i) => {
      const x = (i % 17) * 50 + (i > 16 ? 25 : 0);
      const y = 845 + (i > 16 ? 60 : 0) + next() * 34;
      const arm = next() > 0.62;
      return `<g fill="${dark}"><circle cx="${x}" cy="${y}" r="27"/><rect x="${x - 38}" y="${y + 22}" width="76" height="200" rx="34"/>${arm ? `<rect x="${x + 16}" y="${y - 100}" width="15" height="150" rx="7" transform="rotate(${next() * 20 - 6} ${x} ${y})"/>` : ""}</g>`;
    }),
  movie: ([dark, mid, bright, pale], next) =>
    `<circle cx="${280 + next() * 240}" cy="370" r="190" fill="${pale}"/>` +
    `<circle cx="400" cy="370" r="330" fill="${bright}" opacity=".22" filter="url(#soft)"/>` +
    times(4, (i) => {
      const y = 560 + i * 100;
      const points = times(
        9,
        (p) => `L${p * 100} ${(y - next() * 130 + i * 12).toFixed(0)}`,
      );
      return `<path d="M0 ${y}${points}L800 1000H0Z" fill="${i === 3 ? dark : mid}" opacity="${0.45 + i * 0.18}"/>`;
    }) +
    `<path d="M392 838h16l10 74h-36Z" fill="${pale}"/><circle cx="400" cy="822" r="15" fill="${pale}"/>`,
  comedy: ([dark, mid, bright, pale], next) =>
    times(
      70,
      (i) =>
        `<rect x="${(i % 7) * 124 - (Math.floor(i / 7) % 2 ? 62 : 0)}" y="${Math.floor(i / 7) * 74}" width="114" height="64" rx="5" fill="${mid}" opacity="${(0.25 + next() * 0.4).toFixed(2)}"/>`,
    ) +
    `<path d="M400-60 760 1000H40Z" fill="${bright}" opacity=".28"/><ellipse cx="400" cy="850" rx="290" ry="72" fill="${pale}" opacity=".85"/>` +
    `<g fill="${dark}"><rect x="391" y="400" width="18" height="450"/><rect x="300" y="838" width="200" height="22" rx="11"/></g>` +
    `<g transform="rotate(-24 400 370)"><rect x="352" y="210" width="96" height="150" rx="48" fill="${pale}"/><path d="M352 270h96M352 300h96M352 240h96" stroke="${mid}" stroke-width="7"/><path d="M360 366h80l-14 150h-52Z" fill="${dark}"/></g>`,
  sports: ([dark, mid, bright, pale], next) =>
    times(
      8,
      (i) =>
        `<path d="M${400 + (i - 4) * 46} 430L${400 + (i - 3) * 46} 430L${400 + (i - 3) * 260} 1000H${400 + (i - 4) * 260}Z" fill="${i % 2 ? mid : bright}" opacity=".75"/>`,
    ) +
    `<path d="M0 430h800" stroke="${pale}" stroke-width="8"/><ellipse cx="400" cy="720" rx="215" ry="72" fill="none" stroke="${pale}" stroke-width="9"/>` +
    [120, 680]
      .map(
        (x) =>
          `<rect x="${x - 7}" y="150" width="14" height="285" fill="${dark}"/>${times(6, (i) => `<circle cx="${x - 40 + (i % 3) * 40}" cy="${110 + Math.floor(i / 3) * 40}" r="16" fill="${pale}"/>`)}<circle cx="${x}" cy="130" r="150" fill="${pale}" opacity=".28" filter="url(#soft)"/>`,
      )
      .join("") +
    `<circle cx="${300 + next() * 200}" cy="${520 + next() * 60}" r="58" fill="${pale}"/>`,
  other: ([, mid, bright, pale], next) =>
    times(16, (i) => {
      const x = 60 + next() * 680;
      const y = 60 + (i / 16) * 860;
      const size = 45 + next() * 85;
      const color = [mid, bright, pale][i % 3];
      return i % 2
        ? `<path d="M${x} ${y - size}L${x + size * 0.75} ${y}L${x} ${y + size}L${x - size * 0.75} ${y}Z" fill="${color}" opacity=".85" transform="rotate(${next() * 70 - 35} ${x} ${y})"/>`
        : `<circle cx="${x}" cy="${y}" r="${size * 0.62}" fill="${color}" opacity=".8"/>`;
    }),
};

export function posterArt(category: string, seed: number) {
  const palette = palettes[seed % palettes.length];
  const next = random(seed + 1);
  const draw = motifs[category] ?? motifs.other;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${palette[0]}"/><stop offset=".62" stop-color="${palette[1]}"/><stop offset="1" stop-color="${palette[0]}"/></linearGradient><filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="42"/></filter></defs><rect width="800" height="1000" fill="url(#sky)"/>${draw(palette, next)}</svg>`;
}
