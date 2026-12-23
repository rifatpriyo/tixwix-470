"use client";
import { usePathname } from "next/navigation";
import { useState, useRef } from "react";
import { ExitIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { mutate } from "@/lib/client-api";
import { withReturn } from "@/lib/return-path";

/** Signs out, and then leads back here through sign-in. For somebody who opened
    a link with the wrong account. */
export function SwitchAccount() {
  return (
    <Logout
      to={withReturn("/login", usePathname())}
      variant="outline"
      className=""
    >
      Use another account
    </Logout>
  );
}

export function Logout({
  to,
  children = "Sign out",
  className = "w-full justify-start px-3 font-medium has-[>svg]:px-3",
  variant = "ghost",
}: Pick<
  React.ComponentProps<typeof Button>,
  "children" | "className" | "variant"
> & {
  /** Where to go then, instead of the sign-in page. */
  to?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  return (
    <div>
      <Button
        variant={variant}
        className={className}
        disabled={pending}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          setPending(true);
          setError("");
          try {
            const result = await mutate("/api/auth/logout", {});
            if (result.redirect) window.location.assign(to ?? result.redirect);
            else setError(result.error ?? "Could not sign out.");
          } catch {
            setError("Could not sign out. Try again.");
          } finally {
            lock.current = false;
            setPending(false);
          }
        }}
      >
        <ExitIcon aria-hidden />
        {pending ? "Signing out…" : children}
      </Button>
      {error && (
        <p role="alert" className="px-3 py-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
