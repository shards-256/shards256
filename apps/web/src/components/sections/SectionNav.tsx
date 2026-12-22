"use client";

import { infoSections } from "@/content/sections";
import { useActiveSection } from "@/hooks/useActiveSection";
import { scrollToId } from "@/lib/dom";
import styles from "./SectionNav.module.css";

const ANCHORS = infoSections.map((section) => section.anchor);

/** Sticky index bar that lets visitors pick a section and shows where they are. */
export function SectionNav() {
  const activeAnchor = useActiveSection(ANCHORS);

  return (
    <nav className={styles.nav} aria-label="Sections">
      <ul className={styles.list}>
        {infoSections.map((section, index) => (
          <li key={section.anchor}>
            <a
              href={`#${section.anchor}`}
              className={styles.link}
              aria-current={activeAnchor === section.anchor ? "location" : undefined}
              onClick={(event) => {
                event.preventDefault();
                scrollToId(section.anchor);
                history.replaceState(null, "", `#${section.anchor}`);
              }}
            >
              <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>
              {section.navLabel}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
