import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";

/** One place that uses an image, with a link to where it is edited. */
export type MediaReference = { where: string; href: string };

/**
 * Everywhere an image is used, live or in an unpublished draft. An image is deleted only when this is empty.
 * Looks at: published usage records, every image column, section and setting data, saved drafts, and image
 * addresses inside rich text (article bodies), so nothing on the site, in preview or waiting to be published can
 * lose its image.
 */
export async function findMediaReferences(db: Database, media: { id: string; url: string }): Promise<MediaReference[]> {
  const refs = new Map<string, MediaReference>();
  const add = (where: string, href: string) => refs.set(`${where}|${href}`, { where, href });
  const contains = (column: unknown, needle: string) => sql`strpos(${column}::text, ${needle}) > 0`;

  const [slides, counters, services, members, articles, books, seo, sections, settings, drafts] = await Promise.all([
    db.select({ id: t.homepageSlides.id, name: t.homepageSlides.kicker }).from(t.homepageSlides).where(eq(t.homepageSlides.imageId, media.id)),
    db.select({ id: t.counters.id, name: t.counters.label }).from(t.counters).where(eq(t.counters.iconId, media.id)),
    db.select({ id: t.services.id, name: t.services.title }).from(t.services).where(eq(t.services.imageId, media.id)),
    db.select({ id: t.teamMembers.id, name: t.teamMembers.name }).from(t.teamMembers).where(eq(t.teamMembers.photoId, media.id)),
    db
      .select({ id: t.articles.id, name: t.articles.title })
      .from(t.articles)
      .where(sql`${t.articles.imageId} = ${media.id} or ${contains(t.articles.body, media.url)}`),
    db.select({ id: t.books.id, name: t.books.title }).from(t.books).where(eq(t.books.coverId, media.id)),
    db.select({ type: t.seoMetadata.entityType, id: t.seoMetadata.entityId, name: t.seoMetadata.title }).from(t.seoMetadata).where(eq(t.seoMetadata.ogImageId, media.id)),
    db
      .select({ key: t.pageSections.key, page: t.pages.key, pageTitle: t.pages.title })
      .from(t.pageSections)
      .innerJoin(t.pages, eq(t.pages.id, t.pageSections.pageId))
      .where(sql`${contains(t.pageSections.data, media.id)} or ${contains(t.pageSections.data, media.url)}`),
    db.select({ key: t.siteSettings.key }).from(t.siteSettings).where(sql`${contains(t.siteSettings.value, media.id)} or ${contains(t.siteSettings.value, media.url)}`),
    db
      .select({ type: t.contentRevisions.entityType, id: t.contentRevisions.entityId })
      .from(t.contentRevisions)
      .where(and(eq(t.contentRevisions.state, "draft"), sql`(${contains(t.contentRevisions.data, media.id)} or ${contains(t.contentRevisions.data, media.url)})`)),
  ]);

  const seen = new Set<string>();
  const mark = (type: string, id: string) => seen.add(`${type}:${id}`);
  for (const s of slides) {
    add(`Home slide “${s.name}”`, "/admin/homepage");
    mark("homepage_slides", s.id);
  }
  for (const c of counters) {
    add(`Counter “${c.name}”`, "/admin/team");
    mark("counters", c.id);
  }
  for (const s of services) {
    add(`Service “${s.name}”`, "/admin/services");
    mark("services", s.id);
  }
  for (const m of members) {
    add(`Team member ${m.name}`, "/admin/team");
    mark("team_members", m.id);
  }
  for (const a of articles) {
    add(`Article “${a.name}”`, `/admin/insights/${a.id}`);
    mark("articles", a.id);
  }
  for (const b of books) {
    add(`Book “${b.name}”`, `/admin/publications/${b.id}`);
    mark("books", b.id);
  }
  for (const s of seo) add(`Social sharing image of “${s.name ?? s.type}”`, `/admin/seo/${s.type}/${s.id}`);
  for (const s of sections) add(s.page === "home" ? "Homepage" : `${s.pageTitle} page (${s.key} section)`, s.page === "home" ? "/admin/homepage" : `/admin/pages/${s.page}`);
  for (const s of settings) add(s.key === "organisation" || s.key === "footer" ? "General Settings" : "Contact Information", s.key === "organisation" || s.key === "footer" ? "/admin/settings" : "/admin/contact");
  for (const d of drafts) add(`An unpublished draft (${d.type.replace(/_/g, " ")})`, `/admin/history/${d.type}/${encodeURIComponent(d.id)}`);
  // Published usage records (kept by publishing) catch anything else.
  const usages = await db.select().from(t.mediaUsages).where(eq(t.mediaUsages.mediaId, media.id));
  for (const u of usages) {
    if (seen.has(`${u.entityType}:${u.entityId}`) || u.entityType === "page_sections" || u.entityType === "site_settings") continue;
    if (u.entityType === "site") add("Site logo (header and footer)", "/admin/settings");
    else add(`Published ${u.entityType.replace(/_/g, " ")} (${u.field})`, `/admin/history/${u.entityType}/${encodeURIComponent(u.entityId)}`);
  }
  return [...refs.values()];
}
