/* eslint-disable @next/next/no-img-element -- next/og draws this; it is not a page. */
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { posterAccent } from "@/lib/accent";
import { dhakaDay, dhakaTime, fromPrice, type EventDetail } from "@/lib/events";

export const shareSize = { width: 1200, height: 630 };
/** next/og cannot join Bangla letters, and the Geist file holds Latin only.
    Text it would draw wrongly is left out; the page's own metadata has it. */
const drawable = (text?: string | null) =>
  text &&
  /^[\u0020-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]+$/.test(text)
    ? text
    : null;
const uri = (type: string, data: Buffer) =>
  `data:image/${type};base64,${data.toString("base64")}`;
const font = (weight: number) =>
  readFile(
    join(
      process.cwd(),
      `node_modules/@fontsource/geist/files/geist-latin-${weight}-normal.woff`,
    ),
  );

async function artwork(poster: Blob | null) {
  if (!poster) return null;
  try {
    const source = sharp(Buffer.from(await poster.arrayBuffer()), {
      limitInputPixels: 50_000_000,
    }).rotate();
    const [front, back, pixels] = await Promise.all([
      source
        .clone()
        .resize({ width: 480, height: 534, fit: "inside" })
        .png()
        .toBuffer({ resolveWithObject: true }),
      source
        .clone()
        .resize({ width: 300, height: 158, fit: "cover" })
        .blur(14)
        .modulate({ brightness: 0.42 })
        .jpeg()
        .toBuffer(),
      source
        .clone()
        .resize({ width: 40, height: 40, fit: "fill" })
        .ensureAlpha()
        .raw()
        .toBuffer(),
    ]);
    return {
      front: uri("png", front.data),
      width: front.info.width,
      height: front.info.height,
      back: uri("jpeg", back),
      accent: posterAccent(pixels),
    };
  } catch {
    // A poster sharp cannot read should not cost the event its preview.
    return null;
  }
}

/** The picture other sites show for a link to an event. Pass only an event the
    public can see. */
export async function shareImage(event: EventDetail, poster: Blob | null) {
  const [art, bold, regular] = await Promise.all([
    artwork(poster),
    font(700),
    font(500),
  ]);
  const title = drawable(event.title);
  const venue = drawable(event.venue?.name);
  const start = event.next_session;
  const accent = art?.accent ?? "#35d0ac";
  const image = new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        width: "100%",
        height: "100%",
        padding: 48,
        gap: 56,
        color: "#f0f5f1",
        backgroundColor: "#08120f",
        fontFamily: "Geist",
      }}
    >
      {art && (
        <img
          src={art.back}
          alt=""
          width={1200}
          height={630}
          style={{ position: "absolute", top: 0, left: 0 }}
        />
      )}
      {art && (
        <img
          src={art.front}
          alt=""
          width={art.width}
          height={art.height}
          style={{ borderRadius: 16 }}
        />
      )}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          gap: 18,
          fontSize: 34,
          fontWeight: 500,
        }}
      >
        {title && (
          <div
            style={{
              fontSize: title.length > 60 ? 48 : title.length > 28 ? 60 : 76,
              fontWeight: 700,
              lineHeight: 1.08,
            }}
          >
            {title}
          </div>
        )}
        {start && (
          <div style={{ color: accent, fontWeight: 700 }}>
            {`${dhakaDay(start)}, ${dhakaTime(start)}`}
          </div>
        )}
        {venue && <div>{venue}</div>}
        <div style={{ color: "#c3d1ca" }}>{fromPrice(event)}</div>
        <div style={{ marginTop: 24, fontWeight: 700 }}>TixWix</div>
      </div>
    </div>,
    {
      ...shareSize,
      fonts: [
        { name: "Geist", data: bold, weight: 700 },
        { name: "Geist", data: regular, weight: 500 },
      ],
    },
  );
  // ImageResponse marks itself publicly cacheable. An event can be withdrawn,
  // so leave the site's private policy in place.
  return new Response(await image.arrayBuffer(), {
    headers: { "Content-Type": "image/png" },
  });
}
