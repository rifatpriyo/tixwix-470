"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPending } from "@/components/link-pending";
import { currentHref, type NavGroup } from "@/lib/navigation";

/** Beside the page on a wide screen. On smaller ones, a strip with the links of
    the section someone is in; the menu in the header has all the others. */
export function WorkspaceNav({
  groups,
  at,
}: {
  groups: NavGroup[];
  /** For the design lab, whose addresses are its own. */
  at?: string;
}) {
  const path = usePathname();
  const here = at ?? path;
  const current = currentHref(here, groups);
  const mark = (href: string) =>
    href === here ? "page" : href === current ? "true" : undefined;
  const section =
    groups.find(({ links }) => links.some(({ href }) => href === current)) ??
    groups[0];
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    const link = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && link)
      box.scrollLeft =
        link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;
  }, [current]);
  return (
    <>
      <nav
        aria-label="Workspace"
        className="sticky top-24 hidden space-y-6 lg:block"
      >
        {groups.map(({ title, links }) => (
          <div key={title}>
            <p className="px-3 pb-1 text-sm text-muted-foreground">{title}</p>
            <ul>
              {links.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={mark(href)}
                    className="flex min-h-10 items-center rounded-md px-3 py-2 text-sm leading-snug font-medium transition-colors hover:bg-accent aria-[current]:bg-secondary aria-[current]:font-semibold aria-[current]:text-primary"
                  >
                    {label}
                    <LinkPending />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <nav aria-label={section.title} className="-mx-4 sm:-mx-8 lg:hidden">
        <div
          ref={strip}
          className="relative flex [scrollbar-width:none] gap-1 overflow-x-auto border-b px-2 sm:px-6"
        >
          {section.links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={mark(href)}
              className="flex min-h-12 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground -outline-offset-2 transition-colors hover:text-foreground aria-[current]:border-primary aria-[current]:text-foreground"
            >
              {label}
              <LinkPending />
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
