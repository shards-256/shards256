import type { ContentBlock } from "@/lib/content/blocks";
import { BlockList } from "./BlockRenderer";
import styles from "./ProseBlocks.module.css";

const tones = {
  default: styles.toneDefault,
  muted: styles.toneMuted,
  accent: styles.toneAccent,
  success: styles.toneSuccess,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
};

/** Content blocks styled for regular pages (sections and docs). */
export function ProseBlocks({ blocks }: { blocks: readonly ContentBlock[] }) {
  return (
    <div className={styles.prose}>
      <BlockList blocks={blocks} classes={styles} tones={tones} />
    </div>
  );
}
