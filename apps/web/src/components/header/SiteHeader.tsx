"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { mainNavigation, ROUTES } from "@/config/routes";
import { socialLinks } from "@/config/site";
import { headerCopy } from "@/content/header";
import { SectionLink } from "@/components/sections/SectionLink";
import { useTerminal } from "@/components/terminal/TerminalProvider";
import { Icon } from "@/components/icons/Icon";
import { BrandMark } from "@/components/ui/BrandMark";
import { PillButton } from "@/components/ui/PillButton";
import { PillLink } from "@/components/ui/PillLink";
import { TerminalGlyph } from "@/components/ui/TerminalGlyph";
import { ConnectWalletButton } from "@/components/wallet/ConnectWalletButton";
import { cn } from "@/lib/cn";
import styles from "./SiteHeader.module.css";

const isActive = (pathname: string, href: string): boolean =>
  href !== ROUTES.home && !href.includes("#") && pathname.startsWith(href);

export function SiteHeader() {
  const pathname = usePathname();
  const { phase, togglePower } = useTerminal();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const menuId = useId();
  const isHome = pathname === ROUTES.home;
  const isOn = phase !== "off";

  // Close the phone menu after navigating.
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const terminalLabel = isOn ? headerCopy.hideTerminal : headerCopy.showTerminal;
  const xLink = socialLinks.find((link) => link.id === "x");
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href={ROUTES.home} className={styles.brand}>
          <BrandMark />
        </Link>

        <nav aria-label="Main" className={styles.nav}>
          {mainNavigation.map((link) => (
            <SectionLink
              key={link.href}
              href={link.href}
              className={cn(styles.navLink, isActive(pathname, link.href) && styles.navLinkActive)}
              aria-current={isActive(pathname, link.href) ? "page" : undefined}
            >
              {link.label}
            </SectionLink>
          ))}
        </nav>

        <div className={styles.actions}>
          {xLink && (
            <a
              href={xLink.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={xLink.label}
              className={cn(styles.socialLink, styles.wide)}
            >
              <Icon name="xBrand" size={16} />
            </a>
          )}
          <PillLink href={ROUTES.apps} keyIcon="arrowRight" className={styles.wide}>
            {headerCopy.openApp}
          </PillLink>
          <ConnectWalletButton />
          {isHome && (
            <PillButton variant="round" onClick={togglePower} aria-pressed={isOn} aria-label={terminalLabel} className={styles.wide}>
              <TerminalGlyph />
            </PillButton>
          )}
          <button
            type="button"
            className={styles.menuButton}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? headerCopy.closeMenu : headerCopy.openMenu}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? "close" : "menu"} size={20} />
          </button>
        </div>
      </div>

      <nav id={menuId} aria-label={headerCopy.menuLabel} className={styles.menu} hidden={!menuOpen}>
        <ul className={styles.menuList}>
          {mainNavigation.map((link) => (
            <li key={link.href}>
              <SectionLink
                href={link.href}
                className={styles.menuLink}
                aria-current={isActive(pathname, link.href) ? "page" : undefined}
                onClick={closeMenu}
              >
                {link.label}
              </SectionLink>
            </li>
          ))}
          <li>
            <Link href={ROUTES.apps} className={styles.menuLink} onClick={closeMenu}>
              {headerCopy.openApp}
            </Link>
          </li>
          {xLink && (
            <li>
              <a
                href={xLink.href}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.menuLink}
                onClick={closeMenu}
              >
                {xLink.label}
              </a>
            </li>
          )}
          {isHome && (
            <li>
              <button
                type="button"
                className={styles.menuLink}
                aria-pressed={isOn}
                onClick={() => {
                  togglePower();
                  closeMenu();
                }}
              >
                {terminalLabel}
              </button>
            </li>
          )}
        </ul>
      </nav>
    </header>
  );
}
