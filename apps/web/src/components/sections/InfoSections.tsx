import { infoSections, sectionsIntro } from "@/content/sections";
import { AsciiFigure } from "@/components/illustrations/AsciiFigure";
import { Reveal } from "@/components/motion/Reveal";
import { SplitWords } from "@/components/motion/SplitWords";
import { IndexLabel } from "./IndexLabel";
import { InfoSection } from "./InfoSection";
import { SectionNav } from "./SectionNav";
import styles from "./InfoSections.module.css";

/** The scrolling alternative to the terminal: every command as a full section. */
export function InfoSections() {
  return (
    <div>
      <header className={styles.intro}>
        <Reveal className={styles.introFrame}>
          <div className={styles.introText}>
            <IndexLabel className={styles.fade} index={0} label={sectionsIntro.eyebrow} />
            <h2 className={styles.title}>
              <SplitWords text={sectionsIntro.title} delay={100} />
            </h2>
            <p className={`${styles.lede} ${styles.fade} ${styles.late}`}>{sectionsIntro.lede}</p>
          </div>
          <AsciiFigure
            className={styles.figure}
            scene={sectionsIntro.figure.scene}
            label="Fig. 00"
            caption={sectionsIntro.figure.caption}
          />
        </Reveal>
      </header>
      <SectionNav />
      {infoSections.map((section, index) => (
        <InfoSection key={section.anchor} section={section} index={index + 1} total={infoSections.length} />
      ))}
    </div>
  );
}
