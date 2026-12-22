"use client";
import { useState, useRef } from "react";
import { ExitIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { mutate } from "@/lib/client-api";
export function Logout() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  return (
    <div>
      <Button
        variant="ghost"
        className="w-full justify-start px-3 font-medium has-[>svg]:px-3"
        disabled={pending}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          setPending(true);
          setError("");
          try {
            const result = await mutate("/api/auth/logout", {});
            if (result.redirect) window.location.assign(result.redirect);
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
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error && (
        <p role="alert" className="px-3 py-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
