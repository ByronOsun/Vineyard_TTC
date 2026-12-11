/**
 * Reads PUBLISHED content from the database and maps it to the shapes the public components render
 * (lib/cms/types.ts). Only `status = 'published'` rows and visible sections are returned; drafts never appear here.
 *
 * No Next.js APIs here, so the mapping can be tested directly against the database (tests-db). Caching, tags and
 * the fallback live in lib/cms/content.ts.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Rich } from "@/lib/content/types";
import type { Database } from "@/lib/db/client";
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

// ------------------------------------------------------------------------------------------ pages and sections

async function pageWithSections(db: Database, key: string) {
  const [page] = await db
    .select()
    .from(t.pages)
    .where(and(eq(t.pages.key, key), eq(t.pages.status, "published")));
  if (!page) throw new MissingContentError(`Page "${key}" is not published`);
  const rows = await db
    .select()
    .from(t.pageSections)
    .where(and(eq(t.pageSections.pageId, page.id), eq(t.pageSections.status, "published")))
    .orderBy(asc(t.pageSections.position));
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

export async function readSettings(db: Database): Promise<SiteSettings> {
  const rows = await db.select().from(t.siteSettings);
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

export async function readNavigation(db: Database): Promise<Navigation> {
  const rows = await db
    .select()
    .from(t.navigationItems)
    .where(and(eq(t.navigationItems.status, "published"), eq(t.navigationItems.enabled, true)))
    .orderBy(asc(t.navigationItems.position));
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

export async function readHome(db: Database): Promise<HomeContent> {
  const { page, required } = await pageWithSections(db, "home");
  const media = await readMedia(db);
  const slides = await db
    .select()
    .from(t.homepageSlides)
    .where(and(eq(t.homepageSlides.status, "published"), eq(t.homepageSlides.enabled, true)))
    .orderBy(asc(t.homepageSlides.position));
  if (!slides.length) throw new MissingContentError("The home screen has no published slides");
  return {
    title: page.title,
    slides: slides.map((s) => ({ image: imageOf(media, s.imageId, `slide ${s.position + 1}`), kicker: s.kicker, heading: s.heading, focus: s.focus })),
    slideInterval: required("settings", "landing-settings").slideInterval,
    search: required("search", "landing-search"),
    cta: required("cta", "landing-cta"),
  };
}

export async function readAbout(db: Database): Promise<AboutContent> {
  const { page, section } = await pageWithSections(db, "about");
  const media = await readMedia(db);
  const im = (id: string, where: string) => imageOf(media, id, where);

  const mission = section("mission", "about-mission");
  const counters = section("counters", "counters");
  const team = section("team", "team");
  const clients = section("clients", "clients");

  const counterRows = counters
    ? await db
        .select()
        .from(t.counters)
        .where(and(eq(t.counters.status, "published"), eq(t.counters.visible, true)))
        .orderBy(asc(t.counters.position))
    : [];
  const memberRows = team
    ? await db
        .select()
        .from(t.teamMembers)
        .where(and(eq(t.teamMembers.status, "published"), eq(t.teamMembers.visible, true)))
        .orderBy(asc(t.teamMembers.position))
    : [];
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
            for (const l of links.filter((l) => l.memberId === m.id)) {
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

export async function readServices(db: Database): Promise<ServicesContent> {
  const { page, section } = await pageWithSections(db, "services");
  const media = await readMedia(db);
  const im = (id: string, where: string) => imageOf(media, id, where);
  const hero = section("hero", "services-hero");
  const offer = section("what-we-offer", "services-what-we-offer");
  const focus = section("key-focus", "services-key-focus");
  const copy = section("get-a-copy", "services-get-a-copy");
  const who = section("who-we-are", "who-we-are");
  const cards = section("offer-cards", "offer-cards");
  const book = section("book-session", "book-session");
  const serviceRows = offer
    ? await db.select().from(t.services).where(eq(t.services.status, "published")).orderBy(asc(t.services.position))
    : [];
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

export async function readArticles(db: Database): Promise<ArticleContent[]> {
  const media = await readMedia(db);
  const rows = await db
    .select({ a: t.articles, category: t.articleCategories.name })
    .from(t.articles)
    .leftJoin(t.articleCategories, eq(t.articles.categoryId, t.articleCategories.id))
    .where(eq(t.articles.status, "published"))
    .orderBy(desc(t.articles.publishedAt));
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

export async function readInsights(db: Database): Promise<InsightsContent> {
  const { required } = await pageWithSections(db, "vineyard-insights");
  const listing = required("listing", "insights-listing");
  return { title: listing.title, readMore: listing.readMore, articles: await readArticles(db) };
}

export async function readPublications(db: Database): Promise<PublicationsContent> {
  const { required } = await pageWithSections(db, "publications");
  const media = await readMedia(db);
  const rows = await db.select().from(t.books).where(eq(t.books.status, "published")).orderBy(asc(t.books.position));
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
      }),
    ),
  };
}

export async function readContact(db: Database): Promise<ContactContent> {
  const { required } = await pageWithSections(db, "contact");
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
      .where(and(eq(t.articles.slug, key), eq(t.articles.status, "published")));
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

/** Slugs of published articles and books (sitemap, 404 handling). */
export async function readPublishedSlugs(db: Database) {
  const [a, b] = await Promise.all([
    db.select({ slug: t.articles.slug }).from(t.articles).where(eq(t.articles.status, "published")),
    db.select({ slug: t.books.slug }).from(t.books).where(eq(t.books.status, "published")),
  ]);
  return { articles: a.map((r) => r.slug), books: b.map((r) => r.slug) };
}
