/**
 * Reads PUBLISHED content from the database and maps it to the shapes the public components render
 * (lib/cms/types.ts). Only `status = 'published'` rows and visible sections are returned; drafts never appear here.
 *
 * No Next.js APIs here, so the mapping can be tested directly against the database (tests-db). Caching, tags and
 * the fallback live in lib/cms/content.ts.
 */
import { and, eq, gt, inArray, isNull, lte, min, or } from "drizzle-orm";
import type { Rich } from "@/lib/content/types";
import type { Database } from "@/lib/db/client";
import { entities, type EntityDef, type EntityType } from "./entities";
import * as t from "@/lib/db/schema";
import { formatPublished } from "./fallback";
import { parseSection, settingSchemas, type SectionData, type SectionType } from "./schemas";
import type {
  AboutContent,
  ArticleContent,
  BookContent,
  ContactContent,
  HomeContent,
  InsightsContent,
  Navigation,
  NavItem,
  PageSeo,
  PublicationsContent,
  RichDoc,
  ServicesContent,
  SiteImage,
  SiteSettings,
} from "./types";

export class MissingContentError extends Error {}

// ------------------------------------------------------------------------------------------ media

export async function readMedia(db: Database): Promise<Map<string, SiteImage>> {
  const rows = await db.select().from(t.mediaAssets);
  return new Map(rows.map((r) => [r.id, { src: r.url, width: r.width ?? 0, height: r.height ?? 0, alt: r.alt }]));
}

function imageOf(media: Map<string, SiteImage>, id: string | null | undefined, where: string): SiteImage {
  const image = id ? media.get(id) : undefined;
  if (!image) throw new MissingContentError(`Image ${id ?? "(none)"} for ${where} is missing`);
  return { ...image };
}

// ------------------------------------------------------------------------------------------ preview support

/**
 * `preview`: also show unpublished (not archived) content, scheduled articles and saved drafts (Draft Mode,
 * administrators only). `now`: the current time (for scheduled articles; tests set it).
 */
export type ReadOptions = { preview?: boolean; now?: Date };

/** Published articles whose scheduled time has come (or that have no schedule). */
const articleIsOut = (now: Date) => or(isNull(t.articles.publishAt), lte(t.articles.publishAt, now));

type Rowish = Record<string, unknown> & { status?: string; draftRevisionId?: string | null; position?: number };

/** In preview, lays each row's saved draft over its live values. */
async function mergeDrafts<R extends Rowish>(db: Database, type: EntityType, rows: R[], opts: ReadOptions): Promise<(R & { __draft?: Record<string, unknown> })[]> {
  if (!opts.preview) return rows;
  const ids = rows.map((r) => r.draftRevisionId).filter((v): v is string => Boolean(v));
  if (!ids.length) return rows;
  const revs = await db.select().from(t.contentRevisions).where(inArray(t.contentRevisions.id, ids));
  const def = entities[type] as EntityDef;
  return rows.map((r) => {
    const rev = revs.find((x) => x.id === r.draftRevisionId);
    if (!rev) return r;
    const data = rev.data as Record<string, unknown>;
    return { ...r, ...(def.toColumns ? def.toColumns(data) : data), __draft: data } as R & { __draft?: Record<string, unknown> };
  });
}

/** Rows to show: published (or, in preview, anything not archived), passing the visibility flags, by position. */
function shown<R extends Rowish>(rows: R[], opts: ReadOptions, flags: ("visible" | "enabled")[] = []): R[] {
  return rows
    .filter((r) => (opts.preview ? r.status !== "archived" : r.status === "published"))
    .filter((r) => flags.every((f) => r[f] !== false))
    .sort((a, b) => (Number(a.position ?? 0) - Number(b.position ?? 0)));
}

// ------------------------------------------------------------------------------------------ pages and sections

async function pageWithSections(db: Database, key: string, opts: ReadOptions) {
  const [page] = shown(await mergeDrafts(db, "pages", await db.select().from(t.pages).where(eq(t.pages.key, key)), opts), opts);
  if (!page) throw new MissingContentError(`Page "${key}" is not published`);
  const rows = shown(await mergeDrafts(db, "page_sections", await db.select().from(t.pageSections).where(eq(t.pageSections.pageId, page.id)), opts), opts);
  const sections = new Map(rows.map((s) => [s.key, s]));
  /** The validated data of a visible section, or null when it is hidden or missing. */
  function section<T extends SectionType>(sectionKey: string, type: T): SectionData<T> | null {
    const s = sections.get(sectionKey);
    if (!s || !s.visible) return null;
    if (s.type !== type) throw new MissingContentError(`Section ${key}/${sectionKey} has type ${s.type}, expected ${type}`);
    return parseSection(type, s.data);
  }
  /** A section the page cannot render without (shown even if marked hidden would leave the page broken). */
  function required<T extends SectionType>(sectionKey: string, type: T): SectionData<T> {
    const s = sections.get(sectionKey);
    if (!s) throw new MissingContentError(`Section ${key}/${sectionKey} is missing`);
    return parseSection(type, s.data);
  }
  return { page, section, required };
}

// ------------------------------------------------------------------------------------------ site-wide

export async function readSettings(db: Database, opts: ReadOptions = {}): Promise<SiteSettings> {
  const rows = await mergeDrafts(db, "site_settings", await db.select().from(t.siteSettings), opts);
  const value = (key: keyof typeof settingSchemas) => {
    const row = rows.find((r) => r.key === key);
    if (!row) throw new MissingContentError(`Setting "${key}" is missing`);
    return settingSchemas[key].parse(row.value);
  };
  const [logoUsage] = await db
    .select({ mediaId: t.mediaUsages.mediaId })
    .from(t.mediaUsages)
    .where(and(eq(t.mediaUsages.entityType, "site"), eq(t.mediaUsages.entityId, "layout"), eq(t.mediaUsages.field, "logo")));
  const media = await readMedia(db);
  const organisation = value("organisation") as SiteSettings["organisation"];
  const contact = value("contact") as SiteSettings["contact"];
  const social = (value("social") as { links: SiteSettings["social"] }).links;
  const footer = value("footer") as SiteSettings["footer"];
  return { organisation, contact, social, footer, logo: imageOf(media, logoUsage?.mediaId, "the site logo") };
}

export async function readNavigation(db: Database, opts: ReadOptions = {}): Promise<Navigation> {
  const rows = shown(await mergeDrafts(db, "navigation_items", await db.select().from(t.navigationItems), opts), opts, ["enabled"]);
  const build = (menu: "main" | "footer" | "landing"): NavItem[] =>
    rows
      .filter((r) => r.menu === menu && !r.parentId)
      .map((r) => {
        const children = rows.filter((c) => c.parentId === r.id).map((c) => ({ label: c.label, href: c.href, external: c.external }));
        return { label: r.label, href: r.href, external: r.external, ...(children.length ? { children } : {}) };
      });
  return { main: build("main"), footer: build("footer"), landing: build("landing") };
}

// ------------------------------------------------------------------------------------------ pages

export async function readHome(db: Database, opts: ReadOptions = {}): Promise<HomeContent> {
  const { page, required } = await pageWithSections(db, "home", opts);
  const media = await readMedia(db);
  const slides = shown(await mergeDrafts(db, "homepage_slides", await db.select().from(t.homepageSlides), opts), opts, ["enabled"]);
  if (!slides.length) throw new MissingContentError("The home screen has no published slides");
  return {
    title: page.title,
    slides: slides.map((s) => ({ image: imageOf(media, s.imageId, `slide ${s.position + 1}`), kicker: s.kicker, heading: s.heading, focus: s.focus })),
    slideInterval: required("settings", "landing-settings").slideInterval,
    search: required("search", "landing-search"),
    cta: required("cta", "landing-cta"),
  };
}

export async function readAbout(db: Database, opts: ReadOptions = {}): Promise<AboutContent> {
  const { page, section } = await pageWithSections(db, "about", opts);
  const media = await readMedia(db);
  const im = (id: string, where: string) => imageOf(media, id, where);

  const mission = section("mission", "about-mission");
  const counters = section("counters", "counters");
  const team = section("team", "team");
  const clients = section("clients", "clients");

  const counterRows = counters ? shown(await mergeDrafts(db, "counters", await db.select().from(t.counters), opts), opts, ["visible"]) : [];
  const memberRows = team ? shown(await mergeDrafts(db, "team_members", await db.select().from(t.teamMembers), opts), opts, ["visible"]) : [];
  const links = memberRows.length
    ? await db
        .select()
        .from(t.teamMemberLinks)
        .where(and(inArray(t.teamMemberLinks.memberId, memberRows.map((m) => m.id)), eq(t.teamMemberLinks.enabled, true)))
    : [];
  // The team cards show Facebook, X (labelled twitter in the component) and LinkedIn.
  const socialKey = { facebook: "facebook", x: "twitter", linkedin: "linkedin" } as const;

  return {
    title: page.title,
    intro: section("intro", "about-intro"),
    mission: mission ? { award: { image: im(mission.award.imageId, "the award"), caption: mission.award.caption }, items: mission.items } : null,
    whyChooseUs: section("why-choose-us", "why-choose-us"),
    counters: counters
      ? {
          background: im(counters.backgroundId, "the counters background"),
          items: counterRows.map((c) => ({ icon: imageOf(media, c.iconId, `counter "${c.label}"`), value: c.value, label: c.label })),
        }
      : null,
    team: team
      ? {
          ...team,
          members: memberRows.map((m) => {
            const social: { facebook?: string; twitter?: string; linkedin?: string } = {};
            // In preview, a draft's own list of links replaces the live links.
            const draftLinks = (m.__draft?.links as { network: string; url: string; enabled: boolean }[] | undefined)?.filter((l) => l.enabled);
            for (const l of draftLinks ?? links.filter((l) => l.memberId === m.id)) {
              const key = socialKey[l.network as keyof typeof socialKey];
              if (key) social[key] = l.url;
            }
            return {
              name: m.name,
              role: m.role,
              image: imageOf(media, m.photoId, `team member ${m.name}`),
              social,
              bio: { paragraphs: m.bioParagraphs as string[], list: m.bioList as string[] },
            };
          }),
        }
      : null,
    clients: clients ? { heading: clients.heading, logos: clients.logoIds.map((id) => im(id, "a client logo")) } : null,
  };
}

export async function readServices(db: Database, opts: ReadOptions = {}): Promise<ServicesContent> {
  const { page, section } = await pageWithSections(db, "services", opts);
  const media = await readMedia(db);
  const im = (id: string, where: string) => imageOf(media, id, where);
  const hero = section("hero", "services-hero");
  const offer = section("what-we-offer", "services-what-we-offer");
  const focus = section("key-focus", "services-key-focus");
  const copy = section("get-a-copy", "services-get-a-copy");
  const who = section("who-we-are", "who-we-are");
  const cards = section("offer-cards", "offer-cards");
  const book = section("book-session", "book-session");
  const serviceRows = offer ? shown(await mergeDrafts(db, "services", await db.select().from(t.services), opts), opts) : [];
  return {
    title: page.title,
    hero: hero ? { image: im(hero.imageId, "the services hero"), heading: hero.heading } : null,
    whatWeOffer: offer
      ? {
          kicker: offer.kicker,
          heading: offer.heading,
          image: im(offer.imageId, "What we offer"),
          items: serviceRows.map((s) => ({ icon: s.icon, title: s.title, text: s.summary as Rich })),
        }
      : null,
    keyFocus: focus ? { kicker: focus.kicker, heading: focus.heading, image: im(focus.imageId, "Key focus"), items: focus.items } : null,
    getACopy: copy
      ? { kicker: copy.kicker, headingBefore: copy.headingBefore, animatedWords: copy.animatedWords, headingAfter: copy.headingAfter, carousel: copy.carouselIds.map((id) => im(id, "the publications carousel")) }
      : null,
    features: section("features", "features"),
    whoWeAre: who ? { kicker: who.kicker, heading: who.heading, text: who.text, image: im(who.imageId, "Who we are"), button: who.button } : null,
    offerCards: cards ? { kicker: cards.kicker, heading: cards.heading, cards: cards.cards.map((c) => ({ image: im(c.imageId, `card ${c.title}`), title: c.title, text: c.text })) } : null,
    bookSession: book ? { kicker: book.kicker, heading: book.heading, text: book.text, image: im(book.imageId, "Book session"), button: book.button } : null,
  };
}

export async function readArticles(db: Database, opts: ReadOptions = {}): Promise<ArticleContent[]> {
  const media = await readMedia(db);
  const categories = new Map((await db.select().from(t.articleCategories)).map((c) => [c.id, c.name]));
  const now = opts.now ?? new Date();
  // The date shown is the scheduled time when there is one, otherwise when it was first published. Scheduled
  // articles stay off the public site until their time; in preview they show, as does an article never published
  // (with today's date).
  const rows = shown(await mergeDrafts(db, "articles", await db.select().from(t.articles), opts), opts)
    .filter((a) => opts.preview || !a.publishAt || a.publishAt <= now)
    .map((a) => ({ a: { ...a, publishedAt: a.publishAt ?? a.publishedAt ?? (opts.preview ? now : null) }, category: a.categoryId ? (categories.get(a.categoryId) ?? null) : null }))
    .sort((x, y) => (y.a.publishedAt?.getTime() ?? 0) - (x.a.publishedAt?.getTime() ?? 0));
  return rows
    .filter(({ a }) => a.publishedAt)
    .map(({ a, category }) => ({
      slug: a.slug,
      title: a.title,
      category: category ?? "",
      published: a.publishedAt!.toISOString(),
      publishedDisplay: formatPublished(a.publishedAt!.toISOString()),
      hits: a.hits,
      ratingCount: a.ratingCount,
      image: a.imageId ? imageOf(media, a.imageId, `article ${a.slug}`) : null,
      excerpt: a.excerpt,
      body: a.body as RichDoc,
    }));
}

export async function readInsights(db: Database, opts: ReadOptions = {}): Promise<InsightsContent> {
  const { required } = await pageWithSections(db, "vineyard-insights", opts);
  const listing = required("listing", "insights-listing");
  return { title: listing.title, readMore: listing.readMore, articles: await readArticles(db, opts) };
}

export async function readPublications(db: Database, opts: ReadOptions = {}): Promise<PublicationsContent> {
  const { required } = await pageWithSections(db, "publications", opts);
  const media = await readMedia(db);
  const rows = shown(await mergeDrafts(db, "books", await db.select().from(t.books), opts), opts);
  return {
    intro: required("intro", "publications-intro"),
    books: rows.map(
      (b): BookContent => ({
        slug: b.slug,
        title: b.title,
        shortTitle: b.shortTitle,
        author: b.author,
        cover: b.coverId ? imageOf(media, b.coverId, `book ${b.slug}`) : null,
        coverAlt: b.coverAlt,
        tagline: b.tagline,
        quote: b.quote as BookContent["quote"],
        overview: b.overview as BookContent["overview"],
        excerpt: b.excerpt as string[],
        formats: b.formats as BookContent["formats"],
        amazonUrl: b.amazonUrl ?? null,
      }),
    ),
  };
}

export async function readContact(db: Database, opts: ReadOptions = {}): Promise<ContactContent> {
  const { required } = await pageWithSections(db, "contact", opts);
  return { page: required("page", "contact-page") as ContactContent["page"], form: required("form", "contact-form") as ContactContent["form"] };
}

// ------------------------------------------------------------------------------------------ SEO and slugs

export async function readSeo(db: Database, kind: "page" | "article" | "book", key: string): Promise<PageSeo | null> {
  let entityId: string | undefined;
  if (kind === "page") [{ id: entityId } = { id: undefined }] = await db.select({ id: t.pages.id }).from(t.pages).where(eq(t.pages.key, key));
  else if (kind === "article")
    [{ id: entityId } = { id: undefined }] = await db
      .select({ id: t.articles.id })
      .from(t.articles)
      .where(and(eq(t.articles.slug, key), eq(t.articles.status, "published"), articleIsOut(new Date())));
  else
    [{ id: entityId } = { id: undefined }] = await db
      .select({ id: t.books.id })
      .from(t.books)
      .where(and(eq(t.books.slug, key), eq(t.books.status, "published")));
  if (!entityId) return null;
  const [seo] = await db
    .select()
    .from(t.seoMetadata)
    .where(and(eq(t.seoMetadata.entityType, kind), eq(t.seoMetadata.entityId, entityId)));
  if (!seo) return null;
  const media = seo.ogImageId ? await readMedia(db) : null;
  return {
    title: seo.title ?? "",
    description: seo.description,
    canonical: seo.canonicalUrl,
    ogTitle: seo.ogTitle,
    ogDescription: seo.ogDescription,
    ogImage: seo.ogImageId && media ? (media.get(seo.ogImageId) ?? null) : null,
    robotsIndex: seo.robotsIndex,
    robotsFollow: seo.robotsFollow,
  };
}

/** When the next scheduled article goes live (to end the cached listing then), or null. */
export async function readNextScheduled(db: Database, now = new Date()): Promise<Date | null> {
  const [{ next }] = await db
    .select({ next: min(t.articles.publishAt) })
    .from(t.articles)
    .where(and(eq(t.articles.status, "published"), gt(t.articles.publishAt, now)));
  return next ?? null;
}

/** Slugs of published articles (whose scheduled time has come) and books (sitemap, 404 handling). */
export async function readPublishedSlugs(db: Database, now = new Date()) {
  const [a, b] = await Promise.all([
    db.select({ slug: t.articles.slug }).from(t.articles).where(and(eq(t.articles.status, "published"), articleIsOut(now))),
    db.select({ slug: t.books.slug }).from(t.books).where(eq(t.books.status, "published")),
  ]);
  return { articles: a.map((r) => r.slug), books: b.map((r) => r.slug) };
}
