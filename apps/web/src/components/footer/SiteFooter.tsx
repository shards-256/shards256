import Link from "next/link";
import { networkConfig } from "@/config/network";
import { appPagePath, docsChapterPath, ROUTES, sectionPath } from "@/config/routes";
import { siteConfig, socialLinks, type SocialLinkId } from "@/config/site";
import { appPages } from "@/content/apps";
import { docsChapters } from "@/content/docs";
import { infoSections } from "@/content/sections";
import { Icon, type IconName } from "@/components/icons/Icon";
import { SectionLink } from "@/components/sections/SectionLink";
import { BrandMark } from "@/components/ui/BrandMark";
import styles from "./SiteFooter.module.css";

const FOOTER_LINKS_PER_COLUMN = 5;

interface FooterLink {
  label: string;
  href: string;
}

const firstLinks = <T,>(items: readonly T[], toLink: (item: T) => FooterLink): FooterLink[] =>
  items.slice(0, FOOTER_LINKS_PER_COLUMN).map(toLink);

const columns: ReadonlyArray<{ title: string; links: readonly FooterLink[] }> = [
  { title: "App", links: firstLinks(appPages, (page) => ({ label: page.navLabel, href: appPagePath(page.segment) })) },
  { title: "Protocol", links: firstLinks(infoSections, (section) => ({ label: section.navLabel, href: sectionPath(section.anchor) })) },
  { title: "Docs", links: firstLinks(docsChapters, (chapter) => ({ label: chapter.title, href: docsChapterPath(chapter.slug) })) },
];

const SOCIAL_ICONS: Record<SocialLinkId, IconName> = {
  x: "xBrand",
  github: "github",
  docs: "book",
  email: "mail",
};

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brandBlock}>
          <Link href={ROUTES.home} className={styles.brand}>
            <BrandMark />
          </Link>
          <p className={styles.tagline}>{siteConfig.description}</p>
          <Link href={ROUTES.apps} className={styles.cta}>
            Open app
            <Icon name="arrowRight" size={16} />
          </Link>
          {socialLinks.length > 0 && (
            <ul className={styles.socials}>
              {socialLinks.map((link) => (
                <li key={link.id}>
                  <a href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label} className={styles.social}>
                    <Icon name={SOCIAL_ICONS[link.id]} size={16} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title} className={styles.column}>
            <p className={styles.columnTitle}>{column.title}</p>
            <ul>
              {column.links.map((link) => (
                <li key={link.href}>
                  <SectionLink href={link.href}>{link.label}</SectionLink>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className={styles.bottom}>
        <span>
          Copyright {year} {siteConfig.name}. All rights reserved.
        </span>
        <span className={styles.network}>
          <span className={styles.dot} aria-hidden="true" />
          Settles on {networkConfig.chain.name}, anchored to Bitcoin
        </span>
      </div>
    </footer>
  );
}
