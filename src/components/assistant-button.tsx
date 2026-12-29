"use client";

import { ChatBubbleIcon } from "@radix-ui/react-icons";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { forgetChat, useSignedIn } from "@/lib/chat";

// Most visits never open it, so it is loaded when somebody does.
const AssistantChat = dynamic(
  () => import("@/components/assistant-chat").then((all) => all.AssistantChat),
  { ssr: false },
);

/** Work for hosts and administrators, the door and signing in. The assistant
    knows nothing about these, and they have bars of their own at the bottom. */
const without =
  /^\/(host|admin|manage|check-in|login|register|forgot-password|auth|lab)(\/|$)/;

/** The way into the chat, in the corner of every other page. */
export function AssistantButton({ always = false }: { always?: boolean }) {
  const pathname = usePathname();
  const signedIn = useSignedIn();
  const [open, setOpen] = useState(false);
  // Once loaded it stays, with what is typed in it.
  const [wanted, setWanted] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const shown = always || !without.test(pathname);
  const start = () => {
    setWanted(true);
    setOpen(true);
  };

  // The next person at this computer must not read it.
  useEffect(() => {
    if (signedIn === false) forgetChat();
  }, [signedIn, pathname]);
  // Signing in leads back here.
  useEffect(() => {
    if (window.location.hash !== "#assistant") return;
    const soon = setTimeout(start);
    return () => clearTimeout(soon);
  }, [pathname]);

  if (!shown) return null;
  return (
    <>
      <Button
        ref={button}
        type="button"
        size="icon"
        aria-label="Chat with the assistant"
        aria-haspopup="dialog"
        hidden={open}
        onClick={start}
        className="chat-button needs-script fixed right-3 z-30 size-12 rounded-full shadow-overlay print:hidden sm:right-4 sm:size-14 [&[hidden]]:hidden"
      >
        <ChatBubbleIcon aria-hidden className="size-6" />
      </Button>
      {wanted && (
        <AssistantChat
          open={open}
          onClose={() => {
            setOpen(false);
            // It is back on the page only after this.
            requestAnimationFrame(() => button.current?.focus());
          }}
        />
      )}
    </>
  );
}
