import * as THREE from "three";

/** Textures drawn in code, so nothing has to be downloaded or licensed. */

function canvas(width: number, height: number) {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  return [surface, surface.getContext("2d")!] as const;
}
/** The same picture on every visit, so screenshots can be compared. */
function randomizer(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
function texture(surface: HTMLCanvasElement, repeat = true, color = true) {
  const result = new THREE.CanvasTexture(surface);
  if (color) result.colorSpace = THREE.SRGBColorSpace;
  if (repeat) result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.anisotropy = 8;
  return result;
}
const gray = (value: number) => {
  const level = Math.round(Math.min(255, Math.max(0, value)));
  return `rgb(${level} ${level} ${level})`;
};

/** Four boards. Light, because the shape's own colour is multiplied in. */
export function plankTexture() {
  const [surface, draw] = canvas(256, 256);
  const random = randomizer(7);
  for (let board = 0; board < 4; board++) {
    const x = board * 64;
    draw.fillStyle = gray(196 + random() * 44);
    draw.fillRect(x, 0, 64, 256);
    for (let line = 0; line < 26; line++) {
      draw.fillStyle = `rgb(0 0 0 / ${0.03 + random() * 0.07})`;
      draw.fillRect(x + random() * 62, 0, 0.6 + random() * 1.6, 256);
    }
    draw.fillStyle = "rgb(0 0 0 / 0.55)";
    draw.fillRect(x, 0, 1.5, 256);
    draw.fillRect(x, (board * 97) % 256, 64, 1.5);
  }
  return texture(surface);
}
export function carpetTexture() {
  const [surface, draw] = canvas(128, 128);
  const random = randomizer(11);
  const pixels = draw.createImageData(128, 128);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const level = 190 + random() * 65;
    pixels.data.set([level, level, level, 255], i);
  }
  draw.putImageData(pixels, 0, 0);
  return texture(surface);
}
export function brickTexture() {
  const [surface, draw] = canvas(512, 512);
  const [relief, dent] = canvas(512, 512);
  const random = randomizer(23);
  draw.fillStyle = "#6d635c";
  draw.fillRect(0, 0, 512, 512);
  dent.fillStyle = "#3a3a3a";
  dent.fillRect(0, 0, 512, 512);
  const [w, h] = [128, 42.67];
  for (let row = 0; row < 12; row++)
    for (let brick = -1; brick < 4; brick++) {
      const x = brick * w + (row % 2) * (w / 2) + 3;
      const y = row * h + 3;
      const tone = random();
      const color = `hsl(${12 + tone * 12} ${20 + random() * 14}% ${30 + random() * 15}%)`;
      // Twice, so bricks that cross the edge meet their other half.
      for (const shift of [0, 512]) {
        draw.fillStyle = color;
        draw.fillRect(x + shift, y, w - 6, h - 6);
        dent.fillStyle = gray(170 + tone * 70);
        dent.fillRect(x + shift, y, w - 6, h - 6);
      }
    }
  for (let speck = 0; speck < 2600; speck++) {
    draw.fillStyle = `rgb(${random() > 0.5 ? "0 0 0" : "255 240 225"} / ${random() * 0.13})`;
    draw.fillRect(
      random() * 512,
      random() * 512,
      1 + random() * 3,
      1 + random() * 2,
    );
  }
  return { map: texture(surface), bump: texture(relief, true, false) };
}
/** Mown stripes and the lines of a small football pitch. */
export function pitchTexture(ratio: number) {
  const width = 1024;
  const height = Math.round(width / ratio);
  const [surface, draw] = canvas(width, height);
  const random = randomizer(5);
  for (let stripe = 0; stripe < 12; stripe++) {
    draw.fillStyle = stripe % 2 ? "#2f7a34" : "#266a2c";
    draw.fillRect((stripe * width) / 12, 0, width / 12 + 1, height);
  }
  for (let blade = 0; blade < 9000; blade++) {
    draw.fillStyle = `rgb(${random() > 0.5 ? "0 30 0" : "190 230 140"} / ${random() * 0.12})`;
    draw.fillRect(random() * width, random() * height, 1.5, 3);
  }
  draw.strokeStyle = "rgb(240 248 240 / 0.92)";
  draw.lineWidth = 5;
  const edge = 34;
  draw.strokeRect(edge, edge, width - edge * 2, height - edge * 2);
  draw.beginPath();
  draw.moveTo(width / 2, edge);
  draw.lineTo(width / 2, height - edge);
  draw.stroke();
  draw.beginPath();
  draw.arc(width / 2, height / 2, height * 0.15, 0, Math.PI * 2);
  draw.stroke();
  for (const side of [0, 1]) {
    const x = side ? width - edge : edge;
    draw.beginPath();
    draw.arc(
      x,
      height / 2,
      height * 0.27,
      Math.PI * (side + -0.5),
      Math.PI * (side + 0.5),
    );
    draw.stroke();
  }
  return texture(surface, false);
}

/** The event's poster, whole, over a large soft copy of itself. */
export function screenPicture(poster: HTMLImageElement | null, accent: string) {
  const [width, height] = [1280, 720];
  const [surface, draw] = canvas(width, height);
  if (!poster) {
    const glow = draw.createRadialGradient(
      width / 2,
      height * 0.95,
      40,
      width / 2,
      height * 0.7,
      width * 0.62,
    );
    glow.addColorStop(0, accent);
    glow.addColorStop(1, "#0a1512");
    draw.fillStyle = glow;
    draw.fillRect(0, 0, width, height);
    return { surface, average: null };
  }
  const { naturalWidth: w, naturalHeight: h } = poster;
  // Drawn tiny and enlarged, because Safari has no canvas blur.
  const [small, shrink] = canvas(24, 14);
  const cover = Math.max(24 / w, 14 / h);
  shrink.imageSmoothingQuality = "high";
  shrink.drawImage(
    poster,
    (24 - w * cover) / 2,
    (14 - h * cover) / 2,
    w * cover,
    h * cover,
  );
  draw.imageSmoothingQuality = "high";
  // In steps, because one big enlargement leaves the outline of every pixel.
  let soft = small;
  for (const [sw, sh] of [
    [8, 5],
    [32, 18],
    [160, 90],
  ]) {
    const [next, paint] = canvas(sw, sh);
    paint.imageSmoothingQuality = "high";
    paint.drawImage(soft, 0, 0, sw, sh);
    soft = next;
  }
  draw.drawImage(soft, 4, 4, 152, 82, 0, 0, width, height);
  draw.fillStyle = "rgb(0 0 0 / 0.42)";
  draw.fillRect(0, 0, width, height);
  const fit = Math.min((width * 0.92) / w, (height * 0.94) / h);
  const [dw, dh] = [w * fit, h * fit];
  draw.shadowColor = "rgb(0 0 0 / 0.55)";
  draw.shadowBlur = 40;
  draw.drawImage(poster, (width - dw) / 2, (height - dh) / 2, dw, dh);
  const { data } = shrink.getImageData(0, 0, 24, 14);
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4)
    for (let part = 0; part < 3; part++) sum[part] += data[i + part];
  const count = (data.length / 4) * 255;
  const average = new THREE.Color().setRGB(
    sum[0] / count,
    sum[1] / count,
    sum[2] / count,
    THREE.SRGBColorSpace,
  );
  return { surface, average };
}
/** A soft round spot, white in the middle. */
export function softSpot() {
  const [surface, draw] = canvas(64, 64);
  const fade = draw.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "rgb(255 255 255 / 1)");
  fade.addColorStop(0.45, "rgb(255 255 255 / 0.55)");
  fade.addColorStop(1, "rgb(255 255 255 / 0)");
  draw.fillStyle = fade;
  draw.fillRect(0, 0, 64, 64);
  return texture(surface, false);
}
export const screenTexture = (surface: HTMLCanvasElement) =>
  texture(surface, false);
