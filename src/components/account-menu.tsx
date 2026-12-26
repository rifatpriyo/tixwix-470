"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDownIcon,
  HamburgerMenuIcon,
  PersonIcon,
} from "@radix-ui/react-icons";
import * as Popover from "radix-ui/popover";
import { HouseLights } from "@/components/house-lights";
import { Logout } from "@/components/logout";
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { accountGroups, type NavViewer } from "@/lib/navigation";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const row =
  "flex min-h-11 items-center rounded-md px-3 text-sm font-medium transition-colors hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-primary";

function Groups({
  viewer,
  close: Close,
}: {
  viewer: NavViewer;
  close: typeof SheetClose | typeof Popover.Close;
}) {
  const path = usePathname();
  return accountGroups(viewer.roles, viewer.payouts, viewer.aftercare).map(
    ({ title, links }) => (
      <section key={title} aria-label={title} className="border-b p-2">
        <p className="px-3 pt-1.5 pb-1 text-xs text-muted-foreground">
          {title}
        </p>
        {links.map(({ href, label }) => (
          <Close key={href} asChild>
            <Link
              href={href}
              className={row}
              aria-current={path === href ? "page" : undefined}
            >
              {label}
            </Link>
          </Close>
        ))}
      </section>
    ),
  );
}

/** Links rather than a role="menu", so Tab and link shortcuts work as usual. */
export function AccountMenu({ viewer }: { viewer: NavViewer }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Account menu"
        className={cn(buttonVariants({ variant: "outline" }), "group px-3")}
      >
        <PersonIcon aria-hidden />
        Account
        <ChevronDownIcon
          aria-hidden
          className="transition-transform group-data-[state=open]:rotate-180"
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label="Account"
          className="z-50 max-h-(--radix-popover-content-available-height) w-68 overflow-y-auto rounded-xl border bg-popover text-popover-foreground shadow-overlay duration-150 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2"
        >
          <p className="truncate border-b px-5 py-3 text-sm text-muted-foreground">
            {viewer.email}
          </p>
          <Groups viewer={viewer} close={Popover.Close} />
          <div className="p-2">
            <Logout />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function MobileMenu({
  viewer,
  theme,
}: {
  viewer: NavViewer | null;
  theme: Theme;
}) {
  const path = usePathname();
  return (
    <Sheet>
      <SheetTrigger
        aria-label="Menu"
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
      >
        <HamburgerMenuIcon className="size-5" />
      </SheetTrigger>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle className="border-b px-5 py-4 text-xl">Menu</SheetTitle>
        <div className="border-b p-2">
          <SheetClose asChild>
            <Link
              href="/events"
              className={row}
              aria-current={path === "/events" ? "page" : undefined}
            >
              Explore events
            </Link>
          </SheetClose>
          <HouseLights
            initial={theme}
            className="w-full justify-between px-3 font-medium text-foreground"
          />
        </div>
        {viewer ? (
          <>
            <Groups viewer={viewer} close={SheetClose} />
            <div className="p-2">
              <Logout />
              <p className="truncate px-3 py-2 text-xs text-muted-foreground">
                Signed in as {viewer.email}
              </p>
            </div>
          </>
        ) : (
          <div className="grid gap-2 p-4">
            <SheetClose asChild>
              <Link href="/register" className={buttonVariants()}>
                Create account
              </Link>
            </SheetClose>
            <SheetClose asChild>
              <Link
                href="/login"
                className={buttonVariants({ variant: "outline" })}
              >
                Sign in
              </Link>
            </SheetClose>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
