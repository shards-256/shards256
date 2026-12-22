import { getAppPage, type AppPageId } from "@/content/apps";
import styles from "./PageHeading.module.css";

interface PageHeadingProps {
  eyebrow: string;
  title: string;
  lede?: string;
  actions?: React.ReactNode;
}

export function PageHeading({ eyebrow, title, lede, actions }: PageHeadingProps) {
  return (
    <header className={styles.heading}>
      <div className={styles.text}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.title}>{title}</h1>
        {lede && <p className={styles.lede}>{lede}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}

/** Heading for one of the app's menu pages, taken from its content entry. */
export function AppPageHeading({ id }: { id: AppPageId }) {
  const page = getAppPage(id);
  return <PageHeading eyebrow={page.eyebrow} title={page.title} lede={page.summary} />;
}
