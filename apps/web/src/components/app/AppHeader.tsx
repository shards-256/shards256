"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { appPagePath, ROUTES } from "@/config/routes";
import { networkConfig } from "@/config/network";
import { appPages, appShellCopy } from "@/content/apps";
import { BrandMark } from "@/components/ui/BrandMark";
import { ConnectWalletButton } from "@/components/wallet/ConnectWalletButton";
import { cn } from "@/lib/cn";
import styles from "./AppHeader.module.css";

const POOLS_PREFIX = `${ROUTES.apps}/pools`;

/** Explore stays active on pool pages, which are reached from it. */
const isActive = (pathname: string, href: string): boolean =>
  href === ROUTES.apps ? pathname === href || pathname.startsWith(POOLS_PREFIX) : pathname.startsWith(href);

/** App header: brand, page menu, network and wallet login in one bar. */
export function AppHeader() {
  const pathname = usePathname();

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link href={ROUTES.home} className={styles.brand} aria-label={appShellCopy.backToSite}>
          <BrandMark />
        </Link>

        <nav aria-label="App" className={styles.nav}>
          {appPages.map((page) => {
            const href = appPagePath(page.segment);
            const active = isActive(pathname, href);
            return (
              <Link key={page.id} href={href} className={cn(styles.item, active && styles.active)} aria-current={active ? "page" : undefined}>
                {page.navLabel}
              </Link>
            );
          })}
        </nav>

        <div className={styles.actions}>
          <span className={styles.network}>
            <span className={styles.dot} aria-hidden="true" />
            {networkConfig.chain.name}
          </span>
          <ConnectWalletButton />
        </div>
      </div>
    </header>
  );
}
