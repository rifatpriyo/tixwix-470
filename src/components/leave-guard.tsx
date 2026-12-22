"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

/** Asks before unsaved work is left behind: with the browser's own question when
    the tab closes or reloads, and with a dialog when a link is followed. The
    Back button cannot be stopped, so keep a copy for that case. */
export function LeaveGuard({
  on,
  onLeave,
}: {
  on: boolean;
  /** Runs once the person has decided to go. */
  onLeave: () => void;
}) {
  const router = useRouter();
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    const unload = (event: BeforeUnloadEvent) => event.preventDefault();
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a");
      if (
        !link ||
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        link.target === "_blank" ||
        link.hasAttribute("download") ||
        link.origin !== window.location.origin ||
        // The same page, for example an anchor.
        link.pathname + link.search ===
          window.location.pathname + window.location.search
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setTo(link.pathname + link.search + link.hash);
    };
    window.addEventListener("beforeunload", unload);
    // On the window and before the page, so that no link gets to act first.
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("click", click, true);
    };
  }, [on]);
  return (
    <Dialog open={to !== null} onOpenChange={(open) => !open && setTo(null)}>
      <DialogContent role="alertdialog" closeButton={false}>
        <DialogTitle className="pr-0">Leave without saving?</DialogTitle>
        <DialogDescription>
          The changes you made since the last save will be lost.
        </DialogDescription>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              const path = to!;
              setTo(null);
              onLeave();
              router.push(path);
            }}
          >
            Leave and lose them
          </Button>
          <Button onClick={() => setTo(null)}>Stay and save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
