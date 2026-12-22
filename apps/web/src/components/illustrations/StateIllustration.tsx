import styles from "./StateIllustration.module.css";

/**
 * Small line illustrations for empty, waiting and error states. One drawing per situation, so a
 * reader can tell at a glance whether something is missing, broken or simply not started yet.
 * Decorative only: the text next to it always carries the meaning.
 */
export type IllustrationName =
  | "empty"
  | "search"
  | "offline"
  | "wallet"
  | "network"
  | "soon"
  | "error"
  | "lost";

const DRAWINGS: Record<IllustrationName, React.ReactNode> = {
  // An open, empty tray.
  empty: (
    <>
      <path className={styles.soft} d="M22 58h76l-8 18H30z" />
      <path d="M22 58l10-24h56l10 24" />
      <path d="M22 58h22l4 8h24l4-8h22" />
      <path className={styles.accent} d="M52 22h16M60 14v16" />
    </>
  ),
  // A magnifier over a sheet with no matching lines.
  search: (
    <>
      <rect className={styles.soft} x="24" y="16" width="48" height="60" rx="4" />
      <path d="M34 30h28M34 40h20M34 50h24" />
      <circle className={styles.accent} cx="76" cy="56" r="14" />
      <path className={styles.accent} d="M86 66l12 12" />
    </>
  ),
  // A plug pulled out of its socket.
  offline: (
    <>
      <path className={styles.soft} d="M16 60h22v-20H16z" />
      <path d="M38 50h10M16 44h22M16 56h22" />
      <path d="M72 38h22v24H72z" />
      <path d="M62 44h10M62 56h10M94 50h12" />
      <path className={styles.accent} d="M52 38l4 6-4 6 4 6-4 6" />
    </>
  ),
  // A closed wallet waiting to be opened.
  wallet: (
    <>
      <rect className={styles.soft} x="20" y="28" width="72" height="48" rx="6" />
      <path d="M20 40h64a8 8 0 0 1 8 8v16" />
      <path d="M28 28l40-12 6 12" />
      <rect className={styles.accent} x="74" y="48" width="22" height="14" rx="4" />
      <circle className={styles.accentFill} cx="82" cy="55" r="2" />
    </>
  ),
  // Two points with arrows between them: switch from one network to the other.
  network: (
    <>
      <circle className={styles.soft} cx="30" cy="48" r="14" />
      <circle cx="90" cy="48" r="14" />
      <path className={styles.accent} d="M48 40h24l-6-6M72 56H48l6 6" />
    </>
  ),
  // A calendar page with a clock: ready soon, nothing for the visitor to fix.
  soon: (
    <>
      <rect className={styles.soft} x="20" y="20" width="56" height="56" rx="5" />
      <path d="M20 34h56M34 14v12M62 14v12" />
      <circle className={styles.accent} cx="82" cy="64" r="16" />
      <path className={styles.accent} d="M82 56v9l6 4" />
    </>
  ),
  // A card with a warning sign.
  error: (
    <>
      <rect className={styles.soft} x="18" y="20" width="84" height="56" rx="6" />
      <path d="M30 64h28M30 54h18" />
      <path className={styles.accent} d="M80 30l14 26H66z" />
      <path className={styles.accent} d="M80 39v8M80 51v1" />
    </>
  ),
  // A signpost pointing two ways.
  lost: (
    <>
      <path d="M60 20v62" />
      <path className={styles.soft} d="M60 26h30l8 8-8 8H60z" />
      <path className={styles.accent} d="M60 48H30l-8 8 8 8h30" />
      <path d="M44 82h32" />
    </>
  ),
};

export function StateIllustration({ name, className }: { name: IllustrationName; className?: string }) {
  return (
    <svg
      className={className ? `${styles.illustration} ${className}` : styles.illustration}
      viewBox="0 0 120 92"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g className={styles.line}>{DRAWINGS[name]}</g>
    </svg>
  );
}
