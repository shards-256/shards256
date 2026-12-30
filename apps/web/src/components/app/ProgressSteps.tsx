import { cn } from "@/lib/cn";
import type { StepState } from "@/lib/indexer/stages";
import styles from "./ProgressSteps.module.css";

export interface ProgressStep {
  id: string;
  label: string;
  /** Short status line, e.g. a progress percentage or an error. */
  detail?: string;
  /** Optional 0-100 progress bar for this step. */
  progress?: number;
  state: StepState;
  link?: { label: string; href: string };
}

const STATE_LABEL: Record<StepState, string> = {
  pending: "Waiting",
  active: "In progress",
  done: "Done",
  error: "Needs attention",
};

/** Vertical status tracker for a multi-transaction action, so the user always sees where it stands. */
export function ProgressSteps({ steps, label }: { steps: readonly ProgressStep[]; label: string }) {
  return (
    <ol className={styles.steps} aria-label={label}>
      {steps.map((step, index) => (
        <li key={step.id} className={cn(styles.step, styles[step.state])} aria-current={step.state === "active" ? "step" : undefined}>
          <span className={styles.marker} aria-hidden="true">
            {index + 1}
          </span>
          <div className={styles.body}>
            <p className={styles.label}>{step.label}</p>
            {step.detail && <p className={styles.detail}>{step.detail}</p>}
            {step.progress !== undefined && (
              <div className={styles.barTrack} role="progressbar" aria-valuenow={step.progress} aria-valuemin={0} aria-valuemax={100}>
                <div className={styles.barFill} style={{ width: `${step.progress}%` }} />
              </div>
            )}
            {step.link && (
              <a className={styles.link} href={step.link.href} target="_blank" rel="noopener noreferrer">
                {step.link.label}
              </a>
            )}
          </div>
          <span className={styles.state}>{STATE_LABEL[step.state]}</span>
        </li>
      ))}
    </ol>
  );
}
