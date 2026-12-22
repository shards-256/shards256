"use client";

import { useTerminal } from "@/components/terminal/TerminalProvider";
import styles from "./PowerButton.module.css";

export function PowerButton() {
  const { phase, togglePower } = useTerminal();
  const isOn = phase !== "off";

  return (
    <span className={styles.group}>
      <span className={styles.led} data-on={isOn} aria-hidden="true" />
      <button
        type="button"
        className={styles.knob}
        onClick={togglePower}
        aria-pressed={isOn}
        aria-label={isOn ? "Power off the terminal" : "Power on the terminal"}
      />
    </span>
  );
}
