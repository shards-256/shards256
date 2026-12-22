"use client";

import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

interface RevealProps {
  as?: ElementType;
  className?: string;
  children: ReactNode;
  /** Share of the element that must be on screen before it plays (on top of a 15% bottom margin). */
  threshold?: number;
}

/**
 * Marks its element with data-revealed="true" the first time it scrolls into view. The motion
 * itself lives in each component's CSS, keyed off that attribute, so content is never hidden
 * when scripts are off and plays once only.
 */
export function Reveal({ as: Tag = "div", className, children, threshold = 0 }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || revealed) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setRevealed(true);
        observer.disconnect();
      },
      { threshold, rootMargin: "0px 0px -15% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [revealed, threshold]);

  return (
    <Tag ref={ref} className={className} data-revealed={revealed ? "true" : "false"}>
      {children}
    </Tag>
  );
}
