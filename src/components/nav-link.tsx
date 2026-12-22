"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPending } from "@/components/link-pending";
import { cn } from "@/lib/utils";

export function NavLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={usePathname() === href ? "page" : undefined}
      className={cn(
        "flex h-11 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors hover:text-primary aria-[current=page]:text-primary",
        className,
      )}
    >
      {children}
      <LinkPending />
    </Link>
  );
}
