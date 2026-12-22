/** Every command the terminal understands. Content refers to these ids, never to raw strings. */
export const COMMAND = {
  help: "help",
  about: "about",
  why256: "why256",
  stack: "stack",
  flow: "flow",
  arch: "arch",
  pools: "pools",
  app: "app",
  revenue: "revenue",
  slashing: "slashing",
  sdk: "sdk",
  readiness: "readiness",
  contact: "contact",
  clear: "clear",
  reboot: "reboot",
} as const;

export type CommandId = (typeof COMMAND)[keyof typeof COMMAND];
