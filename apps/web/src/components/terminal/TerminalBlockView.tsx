import type { ContentBlock } from "@/lib/content/blocks";
import { BlockRenderer } from "@/components/content/BlockRenderer";
import styles from "./TerminalBlockView.module.css";
import toneStyles from "./tones.module.css";

/** Content blocks styled as CRT terminal output. */
export function TerminalBlockView({ block }: { block: ContentBlock }) {
  return <BlockRenderer block={block} classes={styles} tones={toneStyles} />;
}
