/**
 * Structured content shared by the terminal, the scrolling sections and the docs.
 * Each surface renders the same blocks with its own styling.
 */
export type Tone = "default" | "muted" | "accent" | "success" | "warning" | "danger";

export interface LabeledValue {
  label: string;
  value: string;
  tone?: Tone;
}

export interface StatusItem {
  label: string;
  state: string;
  tone: Tone;
  note: string;
}

export type ContentBlock =
  | { kind: "text"; text: string; tone?: Tone }
  | { kind: "heading"; text: string }
  | { kind: "list"; items: readonly string[] }
  | { kind: "steps"; items: readonly string[] }
  | { kind: "pairs"; rows: readonly LabeledValue[] }
  | { kind: "table"; columns: readonly string[]; rows: ReadonlyArray<readonly string[]> }
  /** Read from the API when shown, so they cannot claim more than the contracts do. */
  | { kind: "readiness" }
  | { kind: "revenue" }
  | { kind: "code"; code: string };
