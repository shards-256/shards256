"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, MouseEvent } from "react";
import { ROUTES, sectionPath } from "@/config/routes";
import { useOpenSection } from "./useOpenSection";

const SECTION_PREFIX = sectionPath("");

/**
 * A site link that also works for the home-page sections: on the home page it opens the section
 * on the monitor or below it, depending on whether the monitor is on.
 */
export function SectionLink({ href, onClick, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const pathname = usePathname();
  const openSection = useOpenSection();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (opensElsewhere || pathname !== ROUTES.home || !href.startsWith(SECTION_PREFIX)) return;
    if (!openSection(href.slice(SECTION_PREFIX.length))) return;
    event.preventDefault();
    window.history.pushState(null, "", href);
  };

  return <Link href={href} onClick={handleClick} {...props} />;
}
