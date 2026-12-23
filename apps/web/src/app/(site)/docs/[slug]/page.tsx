import { notFound, permanentRedirect } from "next/navigation";
import { docsChapterPath } from "@/config/routes";
import { docsChapters, findDocsChapter } from "@/content/docs";

export const dynamicParams = false;

export function generateStaticParams() {
  return docsChapters.map((chapter) => ({ slug: chapter.slug }));
}

/** Chapters now open inside the docs index; old chapter links land there. */
export default async function DocsChapterRedirect({ params }: PageProps<"/docs/[slug]">) {
  const chapter = findDocsChapter((await params).slug);
  if (!chapter) notFound();
  permanentRedirect(docsChapterPath(chapter.slug));
}
