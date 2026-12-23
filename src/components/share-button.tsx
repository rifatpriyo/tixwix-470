"use client";

import { useEffect, useRef, useState } from "react";
import { Share1Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The device's own share sheet, or a copied link where there is none. It shares
    the page it is on, or the page at `path`. */
export function ShareButton({
  title,
  path,
  text,
  children = "Share",
  variant = "outline",
  size = "lg",
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "title"> & {
  title: string;
  path?: string;
  /** Goes with the link on the share sheet. */
  text?: string;
}) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function share() {
    const url = window.location.origin + (path ?? window.location.pathname);
    if (navigator.share) {
      // Closing the sheet rejects too, and needs no message.
      await navigator.share({ title, text, url }).catch(() => {});
      return;
    }
    const copied = await navigator.clipboard?.writeText(url).then(
      () => true,
      () => false,
    );
    clearTimeout(timer.current);
    setMessage(
      copied
        ? "Link copied"
        : path
          ? `Copy this link: ${url}`
          : "Copy the link from the address bar",
    );
    // A link that has to be copied by hand stays.
    if (!copied && path) return;
    timer.current = setTimeout(() => setMessage(""), 4000);
  }
  return (
    <span
      className={cn("needs-script inline-flex items-center gap-3", className)}
    >
      <Button
        {...props}
        variant={variant}
        size={size}
        onClick={() => void share()}
      >
        <Share1Icon />
        {children}
      </Button>
      <span role="status" className="min-w-0 text-sm break-words">
        {message}
      </span>
    </span>
  );
}
