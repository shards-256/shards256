import { SiteFooter } from "@/components/footer/SiteFooter";
import { AppHeader } from "./AppHeader";
import styles from "./AppShell.module.css";

/** Web app frame: one header with the module menu and wallet login, content below. */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.shell}>
      <AppHeader />
      <main className={styles.content}>{children}</main>
      <SiteFooter />
    </div>
  );
}
