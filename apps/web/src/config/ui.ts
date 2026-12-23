/** DOM ids shared between components that scroll to or label each other. */
export const SECTION_IDS = {
  hero: "intro",
  workbench: "workbench",
  terminalInput: "terminal-input",
} as const;

/** Timing used by the boot sequence and live widgets, in milliseconds. */
export const MOTION = {
  bootLineIntervalMs: 280,
  bootSettleMs: 700,
  diskInsertMs: 650,
} as const;

/** MIME type used to carry a disk's command through native drag and drop. */
export const DISK_DRAG_MIME = "application/x-shards256-disk";
