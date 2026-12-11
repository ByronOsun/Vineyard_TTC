import type { Metadata } from "next";
import type { PageSeo, SiteSettings } from "./types";

/**
 * Builds page metadata from CMS SEO fields, producing the same metadata the pages set before the CMS:
 * title, optional description, canonical URL (the page's own path unless an override is set), Open Graph fields
 * on top of the shared ones, and robots rules only when a page opts out of indexing.
 */
export function openGraphBase(settings: SiteSettings) {
  return {
    siteName: settings.organisation.name,
    locale: settings.organisation.locale,
    type: "website" as const,
    images: [{ url: settings.logo.src, width: settings.logo.width, height: settings.logo.height, alt: settings.logo.alt }],
  };
}

export function buildMetadata(
  seo: PageSeo | null,
  settings: SiteSettings,
  path: string,
  fallbackTitle: string,
  openGraphExtra: Record<string, unknown> = {},
): Metadata {
  const title = seo?.title || fallbackTitle;
  const description = seo?.description ?? undefined;
  const ogDescription = seo?.ogDescription ?? description;
  const base = openGraphBase(settings);
  return {
    title,
    ...(description ? { description } : {}),
    alternates: { canonical: seo?.canonical || path },
    openGraph: {
      ...base,
      ...(seo?.ogImage ? { images: [{ url: seo.ogImage.src, width: seo.ogImage.width, height: seo.ogImage.height, alt: seo.ogImage.alt }] } : {}),
      title: seo?.ogTitle || title,
      url: path,
      ...(ogDescription ? { description: ogDescription } : {}),
      ...openGraphExtra,
    },
    ...(seo && (!seo.robotsIndex || !seo.robotsFollow) ? { robots: { index: seo.robotsIndex, follow: seo.robotsFollow } } : {}),
  };
}
