import { articles } from "@/lib/content/insights";
import { books } from "@/lib/content/books";
import { getDatabase } from "@/lib/db/client";
import { readPublishedSlugs } from "./read";

/**
 * Published article and book slugs for the proxy's real-404 check (proxy.ts). Kept in memory for 30 seconds per
 * server instance, so a newly published item is reachable within that time without querying on every request.
 * If the database is unavailable, the built-in slugs are used (the pages then serve the built-in content too).
 */
const TTL_MS = 30_000;
let cached: { at: number; value: { articles: Set<string>; books: Set<string> } } | undefined;

export async function publishedSlugs() {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  try {
    const s = await readPublishedSlugs(getDatabase());
    cached = { at: Date.now(), value: { articles: new Set(s.articles), books: new Set(s.books) } };
  } catch (error) {
    console.error(`[cms] slugs: database unavailable, using the built-in list (${error instanceof Error ? error.message : String(error)})`);
    cached = { at: Date.now(), value: { articles: new Set(articles.map((a) => a.slug)), books: new Set(books.map((b) => b.slug)) } };
  }
  return cached.value;
}

const RECHECK_MS = 5_000;

/**
 * Whether an article or book address is published. The proxy runs as its own bundle, so `forgetPublishedSlugs()`
 * from a Server Action does not reach its copy of the list: on a miss, the list is reloaded if it is more than
 * 5 seconds old, so a newly published item is reachable at once, while unknown addresses cost at most one query
 * every 5 seconds per server instance.
 */
export async function isPublishedSlug(kind: "articles" | "books", slug: string) {
  if ((await publishedSlugs())[kind].has(slug)) return true;
  if (cached && Date.now() - cached.at < RECHECK_MS) return false;
  cached = undefined;
  return (await publishedSlugs())[kind].has(slug);
}

/** Forget the cached slugs (after publishing or unpublishing in this instance). */
export function forgetPublishedSlugs() {
  cached = undefined;
}
