"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { docsChapterPath } from "@/config/routes";
import {
  docsChapters,
  docsGroups,
  docsHome,
  docsIndexCopy,
  padNumber,
  sceneForChapter,
  type DocsChapter,
} from "@/content/docs";
import { ProseBlocks } from "@/components/content/ProseBlocks";
import { Icon } from "@/components/icons/Icon";
import { AsciiArt } from "@/components/illustrations/AsciiArt";
import { SplitWords } from "@/components/motion/SplitWords";
import { cn } from "@/lib/cn";
import styles from "./DocsIndex.module.css";

const ALL = "all";
const PANEL_ID = "docs-chapter-panel";
const tabId = (slug: string) => `docs-tab-${slug}`;

const groupOf = (slug: string): string =>
  docsGroups.find((group) => group.chapters.some((chapter) => chapter.slug === slug))?.title ?? "";

const numberOf = (chapter: DocsChapter): number => docsChapters.indexOf(chapter) + 1;

/**
 * The whole documentation on one page: chapters listed as tabs on the left, the selected
 * chapter read in full on the right. The URL keeps the chapter, so links can point at one.
 */
export function DocsIndex({ initialSlug }: { initialSlug: string }) {
  const [filter, setFilter] = useState<string>(ALL);
  const [selectedSlug, setSelectedSlug] = useState(initialSlug);
  const panelRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const visible = filter === ALL ? docsChapters : docsChapters.filter((chapter) => groupOf(chapter.slug) === filter);
  const selected = docsChapters.find((chapter) => chapter.slug === selectedSlug) ?? docsChapters[0];
  const selectedNumber = numberOf(selected);
  const previous = docsChapters[selectedNumber - 2];
  const next = docsChapters[selectedNumber];
  const filters = [
    { id: ALL, label: docsIndexCopy.all, count: docsChapters.length },
    ...docsGroups.map((group) => ({ id: group.title, label: group.title, count: group.chapters.length })),
  ];

  const select = (slug: string, { reveal = false, group = filter } = {}) => {
    // A chapter outside the current filter (from the pager, say) clears the filter.
    if (group !== ALL && groupOf(slug) !== group) setFilter(ALL);
    setSelectedSlug(slug);
    window.history.replaceState(null, "", docsChapterPath(slug));
    const panel = panelRef.current;
    if (!panel) return;
    // Bring the chapter's start into view when it is off screen (always the case on phones).
    const top = panel.getBoundingClientRect().top;
    if (reveal || top < 0 || top > window.innerHeight * 0.6) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  };

  const choose = (id: string) => {
    setFilter(id);
    const first = id === ALL ? docsChapters[0] : docsGroups.find((group) => group.title === id)?.chapters[0];
    if (first) select(first.slug, { group: id });
  };

  // Arrow keys move between chapter tabs, as in any tab list.
  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = visible.findIndex((chapter) => chapter.slug === selected.slug);
    const target =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? visible.length - 1
          : (index + (event.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length;
    const slug = visible[target].slug;
    setSelectedSlug(slug);
    window.history.replaceState(null, "", docsChapterPath(slug));
    listRef.current?.querySelector<HTMLElement>(`#${tabId(slug)}`)?.focus();
  };

  return (
    <div className={styles.index}>
      <div className={styles.top}>
        <header className={cn(styles.cell, styles.hero)}>
          <div className={styles.meta}>
            <span>
              <span className={styles.metaStrong}>02</span> / {docsIndexCopy.marker}
            </span>
            <span>
              {padNumber(docsChapters.length)} {docsIndexCopy.columns.chapter}s
            </span>
          </div>
          <h1 className={styles.title}>
            <SplitWords text={docsIndexCopy.title} trigger="load" delay={150} />
          </h1>
          <p className={styles.tagline}>{docsIndexCopy.tagline}</p>
        </header>

        <figure className={cn(styles.cell, styles.figure)}>
          <div className={styles.meta}>
            <span className={styles.metaStrong}>{docsIndexCopy.figure.label}</span>
            <span>{docsIndexCopy.figure.name}</span>
          </div>
          <div className={styles.art}>
            <AsciiArt scene={docsIndexCopy.figure.scene} cols={56} rows={22} />
          </div>
          <figcaption className={styles.meta}>
            <span className={styles.flow}>
              {docsIndexCopy.figure.from}
              <Icon name="arrowRight" size={12} />
              {docsIndexCopy.figure.to}
            </span>
            <span className={styles.live}>
              <span className={styles.liveDot} aria-hidden="true" />
              {docsIndexCopy.figure.live}
            </span>
          </figcaption>
        </figure>

        <div className={cn(styles.cell, styles.intro)}>
          <p className={styles.meta}>{docsIndexCopy.introMarker}</p>
          <p className={styles.lede}>{docsHome.lede}</p>
          <ol className={styles.groupList}>
            {docsGroups.map((group, index) => (
              <li key={group.title}>
                <button type="button" className={styles.groupButton} onClick={() => choose(group.title)}>
                  <span className={styles.number}>{padNumber(index + 1)}</span>
                  {group.title}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className={styles.filters} role="group" aria-label="Filter chapters">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.filter}
            aria-pressed={filter === item.id}
            onClick={() => choose(item.id)}
          >
            <span>{item.label}</span>
            <span className={styles.count}>{padNumber(item.count)}</span>
          </button>
        ))}
      </div>

      <div className={styles.main}>
        <div className={styles.listCell}>
          <div className={styles.listHead} aria-hidden="true">
            <span>{docsIndexCopy.columns.number}</span>
            <span>{docsIndexCopy.columns.chapter}</span>
            <span className={styles.wideOnly}>{docsIndexCopy.columns.group}</span>
            <span className={styles.end}>{docsIndexCopy.columns.sections}</span>
          </div>
          <div
            ref={listRef}
            key={filter}
            role="tablist"
            aria-orientation="vertical"
            aria-label={docsIndexCopy.listLabel}
            className={styles.list}
            onKeyDown={onListKey}
          >
            {visible.map((chapter, row) => {
              const active = chapter.slug === selected.slug;
              return (
                <button
                  key={chapter.slug}
                  id={tabId(chapter.slug)}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={PANEL_ID}
                  tabIndex={active ? 0 : -1}
                  className={styles.row}
                  style={{ "--row": row } as React.CSSProperties}
                  onClick={() => select(chapter.slug)}
                >
                  <span className={styles.number}>{padNumber(numberOf(chapter))}</span>
                  <span className={styles.rowTitle}>{chapter.title}</span>
                  <span className={cn(styles.mono, styles.wideOnly)}>{groupOf(chapter.slug)}</span>
                  <span className={cn(styles.mono, styles.end)}>{padNumber(chapter.sections.length)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <section
          ref={panelRef}
          id={PANEL_ID}
          role="tabpanel"
          aria-labelledby={tabId(selected.slug)}
          className={styles.panel}
        >
          <div className={cn(styles.meta, styles.panelBar)}>
            <span>{docsIndexCopy.selected}</span>
            <span>
              <span className={styles.metaStrong}>{padNumber(selectedNumber)}</span> / {padNumber(docsChapters.length)}
            </span>
          </div>

          <div key={selected.slug} className={styles.chapter}>
            <div className={styles.chapterHead}>
              <div className={styles.chapterIntro}>
                <p className={styles.meta}>{groupOf(selected.slug)}</p>
                <h2 className={styles.chapterTitle}>{selected.title}</h2>
                <p className={styles.chapterSummary}>{selected.summary}</p>
              </div>
              <div className={styles.chapterArt}>
                <AsciiArt scene={sceneForChapter(selected.slug)} cols={48} rows={24} />
              </div>
            </div>

            <nav className={styles.contents} aria-label={docsIndexCopy.contents}>
              <p className={styles.meta}>{docsIndexCopy.contents}</p>
              <ol className={styles.contentsList}>
                {selected.sections.map((section, index) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`} className={styles.contentsLink}>
                      <span className={styles.number}>{padNumber(index + 1)}</span>
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            {selected.sections.map((section, index) => (
              <section key={section.id} id={section.id} className={styles.section}>
                <h3 className={styles.sectionTitle}>
                  <span className={styles.sectionNumber}>{padNumber(index + 1)}</span>
                  {section.title}
                </h3>
                <ProseBlocks blocks={section.blocks} />
              </section>
            ))}

            <div className={styles.pager}>
              {previous ? (
                <button type="button" className={styles.pagerLink} onClick={() => select(previous.slug, { reveal: true })}>
                  <span className={styles.meta}>
                    <span className={styles.flow}>
                      <Icon name="arrowLeft" size={12} />
                      {docsIndexCopy.previous} / {padNumber(selectedNumber - 1)}
                    </span>
                  </span>
                  <span className={styles.pagerName}>{previous.title}</span>
                </button>
              ) : (
                <span />
              )}
              {next && (
                <button
                  type="button"
                  className={cn(styles.pagerLink, styles.pagerNext)}
                  onClick={() => select(next.slug, { reveal: true })}
                >
                  <span className={styles.meta}>
                    <span className={styles.flow}>
                      {docsIndexCopy.next} / {padNumber(selectedNumber + 1)}
                      <Icon name="arrowRight" size={12} />
                    </span>
                  </span>
                  <span className={styles.pagerName}>{next.title}</span>
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      <footer className={styles.status}>
        <span className={styles.live}>
          <span className={styles.liveDot} aria-hidden="true" />
          {docsIndexCopy.status.left}
        </span>
        <span className={styles.wideOnly}>{docsIndexCopy.status.center}</span>
        <span className={styles.wideOnly}>{docsIndexCopy.status.right}</span>
      </footer>
    </div>
  );
}
