import { cn } from "@/lib/cn";
import styles from "./Panel.module.css";

interface PanelProps {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/** Bordered surface used for every block inside the app. */
export function Panel({ title, description, actions, children, className }: PanelProps) {
  return (
    <section className={cn(styles.panel, className)}>
      {(title || actions) && (
        <header className={styles.header}>
          <div>
            {title && <h2 className={styles.title}>{title}</h2>}
            {description && <p className={styles.description}>{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}
