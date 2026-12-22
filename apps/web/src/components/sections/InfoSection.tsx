import type { InfoSectionDefinition } from "@/content/sections";
import { ProseBlocks } from "@/components/content/ProseBlocks";
import { AsciiFigure } from "@/components/illustrations/AsciiFigure";
import { Reveal } from "@/components/motion/Reveal";
import { SplitWords } from "@/components/motion/SplitWords";
import { getCommandBlocks } from "@/lib/terminal/registry";
import { cn } from "@/lib/cn";
import { IndexLabel } from "./IndexLabel";
import { OpenInTerminalButton } from "./OpenInTerminalButton";
import styles from "./InfoSection.module.css";

interface InfoSectionProps {
  section: InfoSectionDefinition;
  index: number;
  total: number;
}

/** One information section, filled from the same commands the terminal prints. */
export function InfoSection({ section, index, total }: InfoSectionProps) {
  const blocks = section.commands.flatMap((command) => getCommandBlocks(command));
  const titleId = `${section.anchor}-title`;

  return (
    <section id={section.anchor} className={styles.section} aria-labelledby={titleId}>
      <Reveal className={styles.frame}>
        <span className={styles.rule} aria-hidden="true" />
        <div className={cn(styles.bar, styles.fade)}>
          <IndexLabel index={index} total={total} label={section.navLabel} />
          <OpenInTerminalButton command={section.commands[0]} />
        </div>

        <h2 id={titleId} className={styles.title}>
          <SplitWords text={section.title} delay={120} />
        </h2>

        <div className={cn(styles.grid, index % 2 === 0 && styles.flipped)}>
          <div className={styles.aside}>
            <p className={cn(styles.lede, styles.fade, styles.late)}>{section.lede}</p>
            <AsciiFigure
              className={styles.figure}
              scene={section.figure.scene}
              label={`Fig. ${String(index).padStart(2, "0")}`}
              caption={section.figure.caption}
            />
          </div>
          <div className={cn(styles.body, styles.fade, styles.later)}>
            <ProseBlocks blocks={blocks} />
          </div>
        </div>
      </Reveal>
    </section>
  );
}
