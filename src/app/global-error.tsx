"use client";
import "./globals.css";
import { Button } from "@/components/ui/button";
/** Replaces the whole document when the site frame itself fails. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" data-theme="dark">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
        <title>TixWix is unavailable</title>
        <h1 className="page-title">TixWix is unavailable</h1>
        <p className="max-w-md text-muted-foreground">
          We could not reach our service. Nothing you booked has changed.
        </p>
        <Button onClick={() => retry()}>Try again</Button>
      </body>
    </html>
  );
}
