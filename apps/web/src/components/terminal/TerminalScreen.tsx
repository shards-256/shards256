"use client";

import { useEffect } from "react";
import { siteConfig } from "@/config/site";
import { isTypingTarget } from "@/lib/dom";
import { AttractScreen } from "./AttractScreen";
import { BootSequence } from "./BootSequence";
import { TerminalConsole } from "./TerminalConsole";
import { useTerminal } from "./TerminalProvider";
import styles from "./TerminalScreen.module.css";

/** Boots the node on the first plain key press anywhere on the page. */
function usePressAnyKeyToBoot(enabled: boolean, boot: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const isModified = event.metaKey || event.ctrlKey || event.altKey;
      if (isModified || event.key === "Tab" || isTypingTarget(event.target)) return;
      boot();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, boot]);
}

/** Everything drawn on the CRT glass, switched by the node's power phase. */
export function TerminalScreen() {
  const { phase, boot } = useTerminal();
  usePressAnyKeyToBoot(phase === "idle", boot);

  switch (phase) {
    case "idle":
      return (
        <button type="button" className={styles.bootTrigger} onClick={boot} aria-label="Boot the SHARDS256 terminal">
          <AttractScreen />
        </button>
      );
    case "booting":
      return <BootSequence />;
    case "ready":
      return (
        <div className={styles.session}>
          <div className={styles.titleBar} aria-hidden="true">
            <span className={styles.led} />
            <span>
              {siteConfig.device.cliName} v{siteConfig.device.cliVersion}
            </span>
            <span className={styles.titleHint}>{siteConfig.device.tagline}</span>
          </div>
          <TerminalConsole />
        </div>
      );
    case "off":
      return <div className={styles.off} aria-label="Terminal is powered off" role="img" />;
  }
}
