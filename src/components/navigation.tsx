import Link from "next/link";
import { AccountMenu, MobileMenu } from "@/components/account-menu";
import { EventSearch } from "@/components/event-search";
import { HouseLights } from "@/components/house-lights";
import { Logo } from "@/components/logo";
import { NavLink } from "@/components/nav-link";
import { buttonVariants } from "@/components/ui/button";
import type { NavViewer } from "@/lib/navigation";
import type { Theme } from "@/lib/theme";
import { showsAftercare } from "@/services/aftercare";
import { pageContext } from "@/services/context";
import { showsPayouts } from "@/services/payouts";

export async function Navigation({ theme }: { theme: Theme }) {
  const context = await pageContext();
  const [payouts, aftercare] = await Promise.all([
    showsPayouts(context),
    showsAftercare(context),
  ]);
  const viewer: NavViewer | null = context && {
    email: context.viewer.email,
    roles: context.viewer.roles,
    payouts,
    aftercare,
  };
  return (
    <header
      // Pages that are the same for everybody find out here whether to ask more.
      data-signed-in={viewer ? "" : undefined}
      className="sticky top-0 z-40 border-b bg-background"
    >
      <nav
        aria-label="Main navigation"
        className="mx-auto flex h-16 max-w-(--site-width) items-center gap-1 px-4 sm:px-8 md:gap-2 lg:gap-4"
      >
        <Link href="/" className="mr-auto rounded-md md:mr-2">
          <Logo />
        </Link>
        <NavLink href="/events" className="mr-auto hidden md:flex">
          Explore events
        </NavLink>
        <EventSearch />
        <HouseLights initial={theme} className="hidden md:flex" />
        <div className="hidden items-center gap-2 md:flex">
          {viewer ? (
            <AccountMenu viewer={viewer} />
          ) : (
            <>
              <NavLink href="/login">Sign in</NavLink>
              <Link href="/register" className={buttonVariants()}>
                Create account
              </Link>
            </>
          )}
        </div>
        <div className="md:hidden">
          <MobileMenu viewer={viewer} theme={theme} />
        </div>
      </nav>
    </header>
  );
}
