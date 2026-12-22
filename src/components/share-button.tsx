"use client";

import { useEffect, useRef, useState } from "react";
import { Share1Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";

/** The device's own share sheet, or a copied link where there is none. */
export function ShareButton({ title }: { title: string }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function share() {
    const url = window.location.origin + window.location.pathname;
    if (navigator.share) {
      // Closing the sheet rejects too, and needs no message.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    const copied = await navigator.clipboard?.writeText(url).then(
      () => true,
      () => false,
    );
    setMessage(copied ? "Link copied" : "Copy the link from the address bar");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(""), 4000);
  }
  return (
    <span className="needs-script inline-flex items-center gap-3">
      <Button variant="outline" size="lg" onClick={() => void share()}>
        <Share1Icon />
        Share
      </Button>
      <span role="status" className="text-sm">
        {message}
      </span>
    </span>
  );
}
