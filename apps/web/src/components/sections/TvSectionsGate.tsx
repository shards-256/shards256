"use client";

import { useEffect, useEffectEvent, type ReactNode } from "react";
import { useTerminal } from "@/components/terminal/TerminalProvider";
import { scrollToId } from "@/lib/dom";
import { useOpenSection } from "./useOpenSection";

/** Shows the below-TV scrolling sections only when the CRT monitor is powered off. */
export function TvSectionsGate({ children }: { children: ReactNode }) {
  const { phase, requestedSection, completeShowSection } = useTerminal();
  const openSection = useOpenSection();
  const isOpen = phase === "off";

  // Open the section named in the address, for links from other pages and shared links.
  const openFromAddress = useEffectEvent(() => {
    openSection(window.location.hash.slice(1));
  });
  useEffect(() => {
    const onHashChange = () => openFromAddress();
    // Deferred, so an effect that React runs twice still opens the section once.
    const timer = setTimeout(onHashChange);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  // Scroll once the sections are on the page.
  useEffect(() => {
    if (!isOpen || !requestedSection) return;
    scrollToId(requestedSection);
    completeShowSection();
  }, [isOpen, requestedSection, completeShowSection]);

  return isOpen ? <>{children}</> : null;
}
