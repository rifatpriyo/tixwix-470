"use client";

import { useEffect } from "react";
import { setChatPlace } from "@/lib/chat";

/** Tells the chat what this page is about. It shows nothing itself. */
export function AssistantPlace({
  slug,
  title,
  booking = null,
}: {
  slug: string;
  title: string;
  /** The visitor's own booking, on its page. */
  booking?: string | null;
}) {
  useEffect(() => {
    setChatPlace({ slug, title, booking });
    return () => setChatPlace(null);
  }, [slug, title, booking]);
  return null;
}
