"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { withReturn } from "@/lib/return-path";

/** A way to sign in that leads back to the page it is on. */
export function SignInHere() {
  return (
    <Link
      href={withReturn("/login", usePathname())}
      className={buttonVariants()}
    >
      Sign in
    </Link>
  );
}
