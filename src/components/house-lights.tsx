"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "@radix-ui/react-icons";
import { parseTheme, themeColor, themeCookie, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The attribute on <html> is the one source of truth, so every switch on the
// page agrees and no provider is needed.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
const current = () => parseTheme(document.documentElement.dataset.theme);
function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", themeColor[theme]);
  // Only a colour preference, and the server reads it to avoid a flash.
  document.cookie = `${themeCookie}=${theme}; path=/; max-age=31536000; samesite=lax`;
  listeners.forEach((listener) => listener());
}

export function HouseLights({
  initial,
  className,
}: {
  initial: Theme;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribe, current, () => initial);
  const on = theme === "light";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => apply(on ? "dark" : "light")}
      className={cn(
        "flex h-11 items-center gap-2.5 rounded-md px-2 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
    >
      {/* A tablet has room for the switch but not for its name. */}
      <span className="md:max-lg:sr-only">House lights</span>
      <span
        aria-hidden
        className={cn(
          "flex h-6 w-11 items-center rounded-full border border-input p-0.5 transition-colors",
          on ? "bg-primary" : "bg-field",
        )}
      >
        <span
          className={cn(
            "flex size-4.5 items-center justify-center rounded-full bg-foreground text-background transition-transform [&_svg]:size-3",
            on && "translate-x-5 bg-primary-foreground text-primary",
          )}
        >
          {on ? <SunIcon /> : <MoonIcon />}
        </span>
      </span>
    </button>
  );
}
