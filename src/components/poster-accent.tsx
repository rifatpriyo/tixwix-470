"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { posterAccent } from "@/lib/accent";

/** The poster's own colour, already safe to use as text on a poster header.
    Null when it has none or cannot be read; the category colour stays then. */
export async function readAccent(image: HTMLImageElement) {
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 40, 40);
    return posterAccent(context.getImageData(0, 0, 40, 40).data);
  } catch {
    return null;
  }
}
export const accentStyle = (accent?: string | null) =>
  (accent ? { "--event-accent": accent } : undefined) as
    CSSProperties | undefined;

/** Gives everything inside it the accent of the first poster it contains. */
export function PosterAccent({
  category,
  className,
  children,
}: {
  category: string;
  className?: string;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [accent, setAccent] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    const image =
      root.current?.querySelector<HTMLImageElement>("img[data-poster]");
    if (image)
      void readAccent(image).then((found) => {
        if (current) setAccent(found);
      });
    return () => {
      current = false;
    };
  }, []);
  return (
    <div
      ref={root}
      data-theme="dark"
      data-category={category}
      style={accentStyle(accent)}
      className={className}
    >
      {children}
    </div>
  );
}
