import type { AsciiSceneName } from "@/lib/ascii/scenes";
import { cn } from "@/lib/cn";
import { AsciiArt } from "./AsciiArt";
import styles from "./AsciiFigure.module.css";

interface AsciiFigureProps {
  scene: AsciiSceneName;
  /** Short label in the top bar, e.g. "Fig. 01". */
  label: string;
  caption: string;
  className?: string;
}

/** An ASCII drawing in a hairline frame with corner ticks and a caption. */
export function AsciiFigure({ scene, label, caption, className }: AsciiFigureProps) {
  return (
    <figure className={cn(styles.figure, className)}>
      <div className={styles.bar} aria-hidden="true">
        <span>{label}</span>
        <span className={styles.scene}>{scene}</span>
      </div>
      <div className={styles.canvas}>
        <AsciiArt scene={scene} />
      </div>
      <figcaption className={styles.caption}>{caption}</figcaption>
    </figure>
  );
}
