import type { Metadata } from "next";
import { DocsIndex } from "@/components/docs/DocsIndex";
import { DOCS_CHAPTER_PARAM } from "@/config/routes";
import { docsChapters, docsHome, findDocsChapter } from "@/content/docs";

/** The chapter named in the URL, or the first one. */
const chapterFrom = async (searchParams: PageProps<"/docs">["searchParams"]) => {
  const value = (await searchParams)[DOCS_CHAPTER_PARAM];
  return (typeof value === "string" && findDocsChapter(value)) || docsChapters[0];
};

export async function generateMetadata({ searchParams }: PageProps<"/docs">): Promise<Metadata> {
  const chapter = await chapterFrom(searchParams);
  return chapter === docsChapters[0] && !(await searchParams)[DOCS_CHAPTER_PARAM]
    ? { title: "Docs", description: docsHome.lede }
    : { title: `${chapter.title} | Docs`, description: chapter.summary };
}

export default async function DocsHomePage({ searchParams }: PageProps<"/docs">) {
  const chapter = await chapterFrom(searchParams);
  // Keyed so a link to another chapter (from the footer, say) re-opens the index on it.
  return <DocsIndex key={chapter.slug} initialSlug={chapter.slug} />;
}
