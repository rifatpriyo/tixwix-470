"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { usePostPurchaseAction } from "@/components/post-purchase-action";
import { dhakaDate, textLang } from "@/lib/events";
import { noticeAbout, type Notice } from "@/lib/post-purchase";
import { cn } from "@/lib/utils";

export function NotificationCard({ notice }: { notice: Notice }) {
  const { run, busy, error } = usePostPurchaseAction("/api/notifications");
  const read = !!notice.read_at;
  const state = useRef<HTMLParagraphElement>(null);
  const answered = useRef(false);
  // The button goes away once the notification is read. Focus moves to the line
  // that now says so.
  useEffect(() => {
    if (read && answered.current) state.current?.focus();
  }, [read]);
  const link = "text-link inline-flex min-h-9 items-center text-sm";
  const about = noticeAbout(notice);
  return (
    <article className="relative py-5 pl-5">
      {!read && (
        <span
          aria-hidden
          className="absolute top-7.5 left-0 size-2 rounded-full bg-primary"
        />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2
          className={cn(
            "font-sans text-base font-stretch-normal",
            read ? "font-medium" : "font-semibold",
          )}
        >
          {notice.title}
        </h2>
        <p
          ref={state}
          tabIndex={-1}
          className="text-sm text-muted-foreground tabular-nums"
        >
          {read ? "Read" : "Unread"} · {dhakaDate(notice.delivered_at)}{" "}
          (Asia/Dhaka)
        </p>
      </div>
      {about && (
        <p lang={textLang(about)} className="mt-1 text-sm font-medium">
          {about}
        </p>
      )}
      <p
        lang={textLang(notice.message)}
        className="mt-1 max-w-prose text-sm break-words"
      >
        {notice.message}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 empty:hidden">
        {(notice.ticket_id || notice.transfer_id) && (
          <Link
            className={link}
            href={
              notice.ticket_id
                ? `/tickets/${notice.ticket_id}`
                : `/transfers/${notice.transfer_id}`
            }
          >
            {notice.ticket_id ? "Open ticket" : "Open offer"}
          </Link>
        )}
        {notice.booking_id && (
          <Link
            className={link}
            href={`/checkout/${notice.booking_id}/tickets#${notice.kind === "complaint" ? "complaints" : "booking-options"}`}
          >
            Open booking
          </Link>
        )}
        {notice.waitlist_id && (
          <Link
            className={link}
            href={`/dashboard/waitlist?entry=${notice.waitlist_id}#${notice.waitlist_id}`}
          >
            Open waitlist entry
          </Link>
        )}
        {!read && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              run({ id: notice.id }, () => {
                answered.current = true;
              })
            }
          >
            Mark as read
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}
