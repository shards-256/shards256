import { Fragment } from "react";
import styles from "./SplitWords.module.css";

interface SplitWordsProps {
  text: string;
  /** Delay before the first word, in milliseconds. */
  delay?: number;
  /**
   * "reveal" waits for an ancestor Reveal; "load" plays on page load with CSS alone, for
   * headings that are on screen from the start.
   */
  trigger?: "reveal" | "load";
}

/**
 * Splits a heading into words that each rise out of a mask when an ancestor Reveal plays.
 * Screen readers get the sentence once, as plain text.
 */
export function SplitWords({ text, delay = 0, trigger = "reveal" }: SplitWordsProps) {
  const words = text.split(" ");
  return (
    <>
      <span className={styles.srOnly}>{text}</span>
      <span aria-hidden="true" className={trigger === "load" ? styles.onLoad : undefined}>
        {words.map((word, index) => (
          <Fragment key={`${word}-${index}`}>
            <span className={styles.mask}>
              <span className={styles.word} style={{ transitionDelay: `${delay + index * 55}ms`, animationDelay: `${delay + index * 55}ms` }}>
                {word}
              </span>
            </span>
            {index < words.length - 1 && " "}
          </Fragment>
        ))}
      </span>
    </>
  );
}
