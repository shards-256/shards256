export const ROUTES = {
  home: "/",
  docs: "/docs",
  apps: "/apps",
} as const;

/** Docs chapters open inside the docs index, selected by a query parameter. */
export const DOCS_CHAPTER_PARAM = "chapter";
export const docsChapterPath = (slug: string): string =>
  `${ROUTES.docs}?${DOCS_CHAPTER_PARAM}=${encodeURIComponent(slug)}`;

/** Home-page anchor for an information section. */
export const sectionPath = (anchor: string): string => `${ROUTES.home}#${anchor}`;

export interface NavLink {
  label: string;
  href: string;
}

export const mainNavigation: readonly NavLink[] = [
  { label: "Protocol", href: sectionPath("protocol") },
  { label: "How it works", href: sectionPath("job-flow") },
  { label: "Docs", href: ROUTES.docs },
];

/** App routes: one per page, plus pool detail pages. */
export const appPagePath = (segment: string): string => (segment ? `${ROUTES.apps}/${segment}` : ROUTES.apps);
export const poolPath = (poolId: string): string => `${ROUTES.apps}/pools/${encodeURIComponent(poolId)}`;
export const submitJobPath = (poolId?: string): string =>
  poolId ? `${ROUTES.apps}/submit?pool=${encodeURIComponent(poolId)}` : `${ROUTES.apps}/submit`;
