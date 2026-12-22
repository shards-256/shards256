import { StateIllustration, type IllustrationName } from "@/components/illustrations/StateIllustration";
import styles from "./FullPageState.module.css";

interface FullPageStateProps {
  illustration: IllustrationName;
  eyebrow?: string;
  title: string;
  body: string;
  actions: React.ReactNode;
  /** Announce to screen readers when the state replaces a page that failed. */
  live?: boolean;
}

/** Whole-page message for 404s and unexpected errors, outside any app panel. */
export function FullPageState({ illustration, eyebrow, title, body, actions, live = false }: FullPageStateProps) {
  return (
    <section className={styles.page} role={live ? "alert" : undefined}>
      <StateIllustration name={illustration} className={styles.illustration} />
      {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.body}>{body}</p>
      <div className={styles.actions}>{actions}</div>
    </section>
  );
}
