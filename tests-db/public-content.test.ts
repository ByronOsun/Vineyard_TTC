import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fallbackAbout,
  fallbackContact,
  fallbackHome,
  fallbackInsights,
  fallbackNavigation,
  fallbackPublications,
  fallbackSeo,
  fallbackServices,
  fallbackSettings,
} from "@/lib/cms/fallback";
import { importContent } from "@/lib/cms/migration/import";
import {
  MissingContentError,
  readAbout,
  readContact,
  readHome,
  readInsights,
  readNavigation,
  readPublications,
  readPublishedSlugs,
  readSeo,
  readServices,
  readSettings,
} from "@/lib/cms/read";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { resetTestDatabase } from "./helpers";

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];

beforeAll(async () => {
  ({ db, sql } = await resetTestDatabase());
  const report = await importContent(db);
  expect(report.errors).toEqual([]);
});
afterAll(async () => {
  await sql?.end();
});

describe("published database content equals the site's current content", () => {
  it("settings (organisation, contact, social, footer, logo)", async () => expect(await readSettings(db)).toEqual(fallbackSettings()));
  it("navigation (main bar with dropdowns, footer, home-screen menu)", async () => expect(await readNavigation(db)).toEqual(fallbackNavigation()));
  it("home screen (slides, interval, search pill, Book Now)", async () => expect(await readHome(db)).toEqual(fallbackHome()));
  it("About (intro, mission, why choose us, counters, team, clients)", async () => expect(await readAbout(db)).toEqual(fallbackAbout()));
  it("Services (all eight sections)", async () => expect(await readServices(db)).toEqual(fallbackServices()));
  it("Vineyard Insights and the article", async () => expect(await readInsights(db)).toEqual(fallbackInsights()));
  it("Publications and the four books", async () => expect(await readPublications(db)).toEqual(fallbackPublications()));
  it("Contact page and form wording", async () => expect(await readContact(db)).toEqual(fallbackContact()));
  it("SEO of every page, the article and the books", async () => {
    for (const key of ["home", "about", "services", "vineyard-insights", "publications", "contact", "search"]) expect(await readSeo(db, "page", key), key).toEqual(fallbackSeo("page", key));
    const slugs = await readPublishedSlugs(db);
    for (const s of slugs.articles) expect(await readSeo(db, "article", s)).toEqual(fallbackSeo("article", s));
    for (const s of slugs.books) expect(await readSeo(db, "book", s)).toEqual(fallbackSeo("book", s));
  });
});

describe("only published content is public", () => {
  it("a draft article is not listed and has no public SEO", async () => {
    const [a] = await db.select().from(t.articles);
    await db.update(t.articles).set({ status: "draft" }).where(eq(t.articles.id, a.id));
    expect((await readInsights(db)).articles).toHaveLength(0);
    expect((await readPublishedSlugs(db)).articles).toEqual([]);
    expect(await readSeo(db, "article", a.slug)).toBeNull();
    await db.update(t.articles).set({ status: "published" }).where(eq(t.articles.id, a.id));
  });
  it("a draft book is not in the catalogue", async () => {
    const [b] = await db.select().from(t.books).where(eq(t.books.position, 0));
    await db.update(t.books).set({ status: "draft" }).where(eq(t.books.id, b.id));
    expect((await readPublications(db)).books.map((x) => x.slug)).not.toContain(b.slug);
    await db.update(t.books).set({ status: "published" }).where(eq(t.books.id, b.id));
  });
  it("hidden sections render as null; disabled slides and menu items disappear", async () => {
    const [about] = await db.select().from(t.pages).where(eq(t.pages.key, "about"));
    await db.update(t.pageSections).set({ visible: false }).where(and(eq(t.pageSections.pageId, about.id), eq(t.pageSections.key, "clients")));
    expect((await readAbout(db)).clients).toBeNull();
    await db.update(t.pageSections).set({ visible: true }).where(and(eq(t.pageSections.pageId, about.id), eq(t.pageSections.key, "clients")));

    await db.update(t.homepageSlides).set({ enabled: false }).where(eq(t.homepageSlides.position, 1));
    expect((await readHome(db)).slides).toHaveLength(1);
    await db.update(t.homepageSlides).set({ enabled: true }).where(eq(t.homepageSlides.position, 1));

    const [contactItem] = await db.select().from(t.navigationItems).where(and(eq(t.navigationItems.menu, "main"), eq(t.navigationItems.href, "/contact")));
    await db.update(t.navigationItems).set({ enabled: false }).where(eq(t.navigationItems.id, contactItem.id));
    expect((await readNavigation(db)).main.map((i) => i.href)).not.toContain("/contact");
    await db.update(t.navigationItems).set({ enabled: true }).where(eq(t.navigationItems.id, contactItem.id));
  });
  it("an unpublished page is reported as missing (the site falls back instead of rendering blank)", async () => {
    await db.update(t.pages).set({ status: "draft" }).where(eq(t.pages.key, "services"));
    await expect(readServices(db)).rejects.toThrow(MissingContentError);
    await db.update(t.pages).set({ status: "published" }).where(eq(t.pages.key, "services"));
  });
  it("edits to published content reach the readers (and nothing else changes)", async () => {
    await db.update(t.counters).set({ value: 31 }).where(eq(t.counters.position, 0));
    const about = await readAbout(db);
    expect(about.counters?.items[0].value).toBe(31);
    expect({ ...about, counters: null }).toEqual({ ...fallbackAbout(), counters: null });
    await db.update(t.counters).set({ value: 30 }).where(eq(t.counters.position, 0));
  });
});
