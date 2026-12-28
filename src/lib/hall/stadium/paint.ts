// Adapted from StadiView, https://github.com/thebuggeddev/football-stadium
// Required Notice: Copyright 2026 thebuggeddev. Contact: <thebuggeddev@gmail.com>. Creator: <https://x.com/thebuggeddev>
// PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
// The whole text is in LICENSE.md beside this file.

import * as THREE from "three";

/** The stadium's textures, drawn in code. */

export function canvas(width: number, height: number) {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  return [surface, surface.getContext("2d")!] as const;
}
/** The same numbers on every visit, so screenshots can be compared. */
export function dice(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
function texture(surface: HTMLCanvasElement, repeat = true) {
  const result = new THREE.CanvasTexture(surface);
  result.colorSpace = THREE.SRGBColorSpace;
  if (repeat) result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.anisotropy = 8;
  return result;
}

/** Grass outside the lines, in metres. */
export const margin = 4;
/** The mown pitch with the lines of the laws of the game. */
export function grassTexture() {
  const metre = 16;
  const [width, height] = [
    (105 + margin * 2) * metre,
    (68 + margin * 2) * metre,
  ];
  const [surface, draw] = canvas(width, height);
  const random = dice(5);
  const m = (value: number) => (value + margin) * metre;
  draw.fillStyle = "#418a4e";
  draw.fillRect(0, 0, width, height);
  for (let stripe = -1; stripe < 21; stripe++) {
    draw.fillStyle = stripe % 2 ? "#48935a" : "#3b8049";
    draw.fillRect(m(stripe * 5.25), 0, 5.25 * metre + 1, height);
  }
  for (let blade = 0; blade < 60000; blade++) {
    draw.fillStyle = `rgb(${random() > 0.5 ? "20 66 32" : "190 228 160"} / ${random() * 0.09})`;
    draw.fillRect(random() * width, random() * height, 1.5, 2.5);
  }
  // Worn where the most boots go.
  const worn = (x: number, z: number, rx: number, rz: number, much: number) => {
    const fade = draw.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, `rgb(150 142 92 / ${much})`);
    fade.addColorStop(1, "rgb(150 142 92 / 0)");
    draw.save();
    draw.translate(m(x), m(z));
    draw.scale(rx * metre, rz * metre);
    draw.fillStyle = fade;
    draw.fillRect(-1, -1, 2, 2);
    draw.restore();
  };
  worn(4, 34, 8, 11, 0.4);
  worn(101, 34, 8, 11, 0.4);
  worn(52.5, 34, 9, 9, 0.22);
  draw.strokeStyle = draw.fillStyle = "rgb(246 252 247 / 0.95)";
  draw.lineWidth = 0.14 * metre;
  const line = (points: [number, number][]) => {
    draw.beginPath();
    points.forEach(([x, z]) => draw.lineTo(m(x), m(z)));
    draw.stroke();
  };
  const arc = (x: number, z: number, r: number, from: number, to: number) => {
    draw.beginPath();
    draw.arc(m(x), m(z), r * metre, from, to);
    draw.stroke();
  };
  const dot = (x: number) => {
    draw.beginPath();
    draw.arc(m(x), m(34), 0.2 * metre, 0, Math.PI * 2);
    draw.fill();
  };
  draw.strokeRect(m(0), m(0), 105 * metre, 68 * metre);
  line([
    [52.5, 0],
    [52.5, 68],
  ]);
  arc(52.5, 34, 9.15, 0, Math.PI * 2);
  dot(52.5);
  for (const side of [0, 1]) {
    const x = (depth: number) => (side ? 105 - depth : depth);
    for (const [deep, half] of [
      [16.5, 20.16],
      [5.5, 9.16],
    ])
      line([
        [x(0), 34 - half],
        [x(deep), 34 - half],
        [x(deep), 34 + half],
        [x(0), 34 + half],
      ]);
    dot(x(11));
    const bow = Math.acos(5.5 / 9.15);
    const way = side ? Math.PI : 0;
    arc(x(11), 34, 9.15, way - bow, way + bow);
    for (const z of [0, 68]) {
      const from = side ? (z ? Math.PI : Math.PI / 2) : z ? -Math.PI / 2 : 0;
      arc(x(0), z, 1, from, from + Math.PI / 2);
    }
  }
  return texture(surface, false);
}

/** A row of tip-up seats from the front. Light, because the colour of the stand
    is multiplied in. The upper half is the back, the lower half the cushion. */
export function seatRowTexture() {
  const [surface, draw] = canvas(256, 64);
  draw.fillStyle = "#1c1f26";
  draw.fillRect(0, 0, 256, 64);
  for (let seat = 0; seat < 4; seat++) {
    const x = seat * 64 + 6;
    draw.fillStyle = "#ffffff";
    draw.beginPath();
    draw.roundRect(x, 3, 52, 30, 8);
    draw.fill();
    draw.fillStyle = "#c4c8cf";
    draw.beginPath();
    draw.roundRect(x, 36, 52, 26, 6);
    draw.fill();
  }
  return texture(surface);
}
/** Lit rooms behind glass, for the walls between the tiers. */
export function concourseTexture() {
  const [surface, draw] = canvas(1024, 64);
  const random = dice(41);
  draw.fillStyle = "#0a101c";
  draw.fillRect(0, 0, 1024, 64);
  for (let pane = 0; pane < 64; pane++) {
    const lit = random() < 0.62;
    draw.fillStyle = lit
      ? `rgb(255 ${198 + random() * 30} ${120 + random() * 50} / ${0.3 + random() * 0.55})`
      : "#101a2c";
    draw.fillRect(pane * 16 + 1.5, 6, 13, 52);
    if (lit && random() < 0.45) {
      // Somebody stands there.
      draw.fillStyle = "rgb(18 24 38 / 0.9)";
      draw.beginPath();
      draw.arc(pane * 16 + 8, 29, 3, 0, Math.PI * 2);
      draw.fill();
      draw.fillRect(pane * 16 + 4.5, 32, 7, 26);
    }
  }
  return texture(surface);
}
/** The wall outside, with lit windows between its panels. */
export function facadeTexture() {
  const [surface, draw] = canvas(1024, 512);
  const random = dice(77);
  draw.fillStyle = "#141c2c";
  draw.fillRect(0, 0, 1024, 512);
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 32; column++) {
      const [x, y] = [column * 32, row * 64];
      const chance = random();
      draw.fillStyle =
        chance < 0.34
          ? `rgb(${chance < 0.22 ? "255 200 128" : "158 204 255"} / ${0.35 + random() * 0.6})`
          : "#0a111e";
      draw.fillRect(x + 6, y + 16, 20, 34);
      draw.fillStyle = "#1d2940";
      draw.fillRect(x, y, 32, 5);
      draw.fillStyle = "#0b111c";
      draw.fillRect(x, y, 1.5, 64);
    }
  return texture(surface);
}
/** What the boards beside the pitch say, again and again. No sponsors. */
export function boardTexture(title: string, accent: string, slim = false) {
  const [surface, draw] = canvas(2048, slim ? 48 : 96);
  const { width, height } = surface;
  const face = `${slim ? 600 : 700} ${height * 0.56}px Geist, "Anek Bangla Variable", "Anek Bangla", Arial, sans-serif`;
  draw.fillStyle = "#04121a";
  draw.fillRect(0, 0, width, height);
  draw.font = face;
  draw.textBaseline = "middle";
  const words = title ? ["TixWix", title] : ["TixWix"];
  const gap = height * 1.1;
  const long = words.reduce(
    (sum, word) => sum + draw.measureText(word).width + gap * 2,
    0,
  );
  // Whole repeats only, squeezed a little, so that the ends of the picture meet.
  const times = Math.max(1, Math.round(width / long));
  draw.scale(width / (times * long), 1);
  let x = gap;
  for (let i = 0; i < times * words.length; i++) {
    const word = words[i % words.length];
    draw.fillStyle = i % words.length ? "#eef6fb" : accent;
    draw.fillText(word, x, height / 2 + height * 0.03);
    x += draw.measureText(word).width + gap * 2;
    draw.fillStyle = "rgb(255 255 255 / 0.35)";
    draw.fillRect(
      x - gap - height * 0.04,
      height * 0.44,
      height * 0.12,
      height * 0.12,
    );
  }
  return texture(surface);
}
/** Four soft shadows, one for each corner with floodlights. */
export function playerShadow() {
  const [surface, draw] = canvas(128, 128);
  draw.translate(64, 64);
  for (const angle of [0.6, 2.54, 3.74, 5.68]) {
    draw.save();
    draw.rotate(angle);
    const fade = draw.createLinearGradient(0, 0, 58, 0);
    fade.addColorStop(0, "rgb(255 255 255 / 0.6)");
    fade.addColorStop(1, "rgb(255 255 255 / 0)");
    draw.fillStyle = fade;
    draw.beginPath();
    draw.ellipse(28, 0, 30, 7, 0, 0, Math.PI * 2);
    draw.fill();
    draw.restore();
  }
  const middle = draw.createRadialGradient(0, 0, 0, 0, 0, 16);
  middle.addColorStop(0, "rgb(255 255 255 / 0.7)");
  middle.addColorStop(1, "rgb(255 255 255 / 0)");
  draw.fillStyle = middle;
  draw.fillRect(-16, -16, 32, 32);
  return texture(surface, false);
}
