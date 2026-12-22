"use client";

import { useEffect, useState } from "react";
import { siteConfig } from "@/config/site";
import { MOTION } from "@/config/ui";
import { bootLines, bootSignOff } from "@/content/scene";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/cn";
import { useTerminal } from "./TerminalProvider";
import styles from "./BootSequence.module.css";
import toneStyles from "./tones.module.css";

/** Prints the node's post-quantum boot log, then hands over to the console. */
export function BootSequence() {
  const { completeBoot } = useTerminal();
  const reduceMotion = usePrefersReducedMotion();
  const [visibleCount, setVisibleCount] = useState(0);
  const shownCount = reduceMotion ? bootLines.length : visibleCount;
  const isComplete = shownCount >= bootLines.length;

  useEffect(() => {
    if (reduceMotion || isComplete) return;
    const timer = window.setTimeout(() => setVisibleCount((count) => count + 1), MOTION.bootLineIntervalMs);
    return () => window.clearTimeout(timer);
  }, [reduceMotion, isComplete, visibleCount]);

  useEffect(() => {
    if (!isComplete) return;
    const timer = window.setTimeout(completeBoot, MOTION.bootSettleMs);
    return () => window.clearTimeout(timer);
  }, [isComplete, completeBoot]);

  const progress = Math.round((shownCount / bootLines.length) * 100);

  return (
    <div className={styles.boot} role="status" aria-live="polite">
      <p className={styles.title}>
        {siteConfig.device.cliName} v{siteConfig.device.cliVersion}, {siteConfig.device.tagline}
      </p>

      <div className={styles.progress} aria-hidden="true">
        <span className={styles.progressFill} style={{ width: `${progress}%` }} />
      </div>

      <ul className={styles.lines}>
        {bootLines.slice(0, shownCount).map((line) => (
          <li key={line.text} className={styles.line}>
            <span>{line.text}</span>
            <span className={styles.dots} aria-hidden="true" />
            {line.status && <span className={cn(toneStyles[line.tone ?? "default"])}>{line.status}</span>}
          </li>
        ))}
      </ul>

      {isComplete && <p className={styles.signOff}>{bootSignOff}</p>}
    </div>
  );
}
