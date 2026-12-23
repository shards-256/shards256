import styles from "./layout.module.css";

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return <div className={styles.shell}>{children}</div>;
}
