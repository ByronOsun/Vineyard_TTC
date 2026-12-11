import type { MetadataRoute } from "next";
import { getInsightsContent, getPublicationsContent, getSeo } from "@/lib/cms/content";
import { site } from "@/lib/site";

/**
 * sitemap.xml (the original site had none): the public pages, and only PUBLISHED books and articles from the CMS.
 * Anything whose SEO settings say "do not index" is left out.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ books }, { articles }] = await Promise.all([getPublicationsContent(), getInsightsContent()]);
  const page = (path: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${site.url}${path}`,
    changeFrequency: "monthly",
    priority,
  });
  const indexable = async (kind: "page" | "article" | "book", key: string) => (await getSeo(kind, key))?.robotsIndex !== false;

  const entries: [MetadataRoute.Sitemap[number], Promise<boolean>][] = [
    [page("/", 1), indexable("page", "home")],
    [page("/about", 0.8), indexable("page", "about")],
    [page("/services", 0.8), indexable("page", "services")],
    [page("/publications", 0.7), indexable("page", "publications")],
    ...books.map((b): [MetadataRoute.Sitemap[number], Promise<boolean>] => [page(`/publications/${b.slug}`, 0.6), indexable("book", b.slug)]),
    [page("/vineyard-insights", 0.6), indexable("page", "vineyard-insights")],
    ...articles.map((a): [MetadataRoute.Sitemap[number], Promise<boolean>] => [
      { ...page(`/vineyard-insights/${a.slug}`, 0.5), lastModified: a.published },
      indexable("article", a.slug),
    ]),
    [page("/contact", 0.7), indexable("page", "contact")],
  ];
  const keep = await Promise.all(entries.map(([, ok]) => ok));
  return entries.filter((_, i) => keep[i]).map(([entry]) => entry);
}
