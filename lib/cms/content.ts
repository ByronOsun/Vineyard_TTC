import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { draftMode } from "next/headers";
import { getDatabase } from "@/lib/db";
import type { Database } from "@/lib/db/client";
import * as fallback from "./fallback";
import * as read from "./read";
import { cmsTags } from "./tags";
import type { PageSeo } from "./types";

/**
 * Public content access layer. Pages and components call these functions; they never query the database.
 *
 * - Results are cached (`'use cache'`, longest lifetime) and tagged, so pages stay in the prerendered static shell.
 *   Publishing in the CMS invalidates the relevant tags (`revalidateTag` / `updateTag`), so changes appear without a
 *   new deployment.
 * - Only published content is returned (lib/cms/read.ts).
 * - If the database cannot be reached or content is incomplete, the error is logged (never shown to visitors) and the
 *   built-in content (lib/cms/fallback.ts) is served, cached for minutes only so the site recovers by itself.
 */

export { cmsTags };

/**
 * Draft Mode (preview) is switched on only for signed-in administrators (app/api/preview). In Draft Mode Next.js
 * bypasses these caches, and the readers also return unpublished content and saved drafts.
 */
async function previewing(): Promise<boolean> {
  return (await draftMode()).isEnabled;
}

/**
 * Content that includes the articles is cached only until the next scheduled article is due, so it appears on its
 * own at that time (give or take a minute) without anyone publishing again.
 */
async function untilNextScheduled(db: Database): Promise<number | null> {
  const next = await read.readNextScheduled(db);
  return next ? Math.max(60, Math.ceil((next.getTime() - Date.now()) / 1000)) : null;
}

async function load<T>(what: string, fromDb: (db: Database, opts: read.ReadOptions) => Promise<T>, builtIn: () => T, options: { scheduled?: boolean } = {}): Promise<T> {
  try {
    const db = getDatabase();
    const value = await fromDb(db, { preview: await previewing() });
    const seconds = options.scheduled ? await untilNextScheduled(db) : null;
    if (seconds) cacheLife({ stale: 60, revalidate: seconds, expire: seconds + 60 });
    else cacheLife("max");
    return value;
  } catch (error) {
    console.error(`[cms] ${what}: database content unavailable, serving the built-in content (${error instanceof Error ? error.message : String(error)})`);
    cacheLife("minutes");
    return builtIn();
  }
}

export async function getSiteSettings() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.settings, cmsTags.media);
  return load("settings", read.readSettings, fallback.fallbackSettings);
}

export async function getNavigation() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.navigation);
  return load("navigation", read.readNavigation, fallback.fallbackNavigation);
}

export async function getHomeContent() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.page("home"), cmsTags.slides, cmsTags.media);
  return load("home", read.readHome, fallback.fallbackHome);
}

export async function getAboutContent() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.page("about"), cmsTags.counters, cmsTags.team, cmsTags.media);
  return load("about", read.readAbout, fallback.fallbackAbout);
}

export async function getServicesContent() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.page("services"), cmsTags.services, cmsTags.media);
  return load("services", read.readServices, fallback.fallbackServices);
}

export async function getInsightsContent() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.page("vineyard-insights"), cmsTags.articles, cmsTags.media);
  return load("insights", read.readInsights, fallback.fallbackInsights, { scheduled: true });
}

export async function getArticle(slug: string) {
  return (await getInsightsContent()).articles.find((a) => a.slug === slug);
}

export async function getPublicationsContent() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.page("publications"), cmsTags.books, cmsTags.media);
  return load("publications", read.readPublications, fallback.fallbackPublications);
}

export async function getBook(slug: string) {
  return (await getPublicationsContent()).books.find((b) => b.slug === slug);
}

export async function getContactContent() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.page("contact"));
  return load("contact", read.readContact, fallback.fallbackContact);
}

export async function getSeo(kind: "page" | "article" | "book", key: string): Promise<PageSeo | null> {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.seo, cmsTags.media);
  return load(`seo ${kind}/${key}`, (db) => read.readSeo(db, kind, key), () => fallback.fallbackSeo(kind, key), { scheduled: kind === "article" });
}

/** Site-search index of the published content (rebuilt whenever any CMS content is published). */
export async function getSearchIndex() {
  "use cache";
  cacheTag(cmsTags.all, cmsTags.search, cmsTags.articles);
  const { buildIndexFrom } = await import("@/lib/search");
  const [home, about, services, insights, contact, settings] = await Promise.all([
    getHomeContent(),
    getAboutContent(),
    getServicesContent(),
    getInsightsContent(),
    getContactContent(),
    getSiteSettings(),
  ]);
  // Rebuilt when the next scheduled article is due (like the Insights listing), otherwise kept until a publish.
  const seconds = await untilNextScheduled(getDatabase()).catch(() => null);
  if (seconds) cacheLife({ stale: 60, revalidate: seconds, expire: seconds + 60 });
  else cacheLife("max");
  return buildIndexFrom({ home, about, services, insights, contact, settings });
}
