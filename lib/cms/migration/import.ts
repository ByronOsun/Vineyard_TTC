/**
 * Content import: copies the existing site content (lib/content/*, lib/site.ts, lib/social.ts, lib/nav.ts and the
 * 29 images in lib/image-data.json) into the CMS database, exactly as it is today.
 *
 * - Runs in one transaction: either everything is imported or nothing is.
 * - Idempotent and non-destructive: a record that already exists (matched by its natural key) is never
 *   overwritten; it is compared with the source instead and reported as verified or as a mismatch. Edits made
 *   later in the CMS are therefore never clobbered by re-running the import.
 * - Every imported row starts with revision 1 ("Imported from …", state published) as its history baseline.
 *
 * Used by scripts/cms/import-content.ts (report: docs/cms-content-migration.md) and by the integration tests.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import sharp from "sharp";
import { about } from "@/lib/content/about";
import { books, publications } from "@/lib/content/books";
import { contactForm, contactPage } from "@/lib/content/contact";
import { home } from "@/lib/content/home";
import { articles, insights } from "@/lib/content/insights";
import { landing } from "@/lib/content/landing";
import { services as servicesContent } from "@/lib/content/services";
import { clients, whatsappBlock } from "@/lib/content/shared";
import imageData from "@/lib/image-data.json";
import { subNav } from "@/lib/nav";
import { contact, footer, footerNav, mainNav, site } from "@/lib/site";
import { socialLinks } from "@/lib/social";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { bookFormats, bookOverview, bookQuote, parseSection, sectionMediaRefs, settingSchemas, type SectionType } from "../schemas";
import { htmlParagraphsToDoc } from "./html-to-doc";

type ImageKey = keyof typeof imageData;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type ImportReport = {
  startedAt: string;
  finishedAt: string;
  dryRun: boolean;
  /** Per table: newly imported, already present and verified, already present but different. */
  tables: Record<string, { imported: number; verified: number; mismatched: number }>;
  images: { key: string; path: string; mediaId: string; width: number; height: number; bytes: number; status: "imported" | "verified" | "mismatched" }[];
  usages: number;
  mismatches: string[];
  /** Source fields that are empty on the original site (not invented). */
  missingFields: string[];
  /** Content deliberately not imported, with the reason. */
  notImported: string[];
  errors: string[];
};

const IMPORT_NOTE = "Imported from the static site content (lib/content) by the content import";

// --------------------------------------------------------------------------------------------- helpers

function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, stable((v as Record<string, unknown>)[k])]),
    );
  return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function mimeFromFormat(format: string | undefined): string {
  switch (format) {
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "svg":
      return "image/svg+xml";
    default:
      throw new Error(`Unsupported image format: ${format}`);
  }
}

// --------------------------------------------------------------------------------------------- import

export async function importContent(db: Database, options: { publicDir?: string; dryRun?: boolean } = {}): Promise<ImportReport> {
  const publicDir = options.publicDir ?? path.join(process.cwd(), "public");
  const report: ImportReport = {
    startedAt: new Date().toISOString(),
    finishedAt: "",
    dryRun: Boolean(options.dryRun),
    tables: {},
    images: [],
    usages: 0,
    mismatches: [],
    missingFields: [],
    notImported: [],
    errors: [],
  };
  const count = (table: string, kind: "imported" | "verified" | "mismatched") => {
    report.tables[table] ??= { imported: 0, verified: 0, mismatched: 0 };
    report.tables[table][kind]++;
  };

  class DryRunRollback extends Error {}

  try {
    await db.transaction(async (tx) => {
      const now = new Date();
      const media = new Map<ImageKey, string>();
      const usages: { mediaId: string; entityType: string; entityId: string; field: string }[] = [];
      const m = (key: ImageKey) => {
        const id = media.get(key);
        if (!id) throw new Error(`Image "${key}" was not registered`);
        return id;
      };

      /** Insert-or-verify by natural key; returns the row id. Writes revision 1 for new rows. */
      async function upsert<Row extends { id: string }>(
        table: string,
        find: () => Promise<Row | undefined>,
        insert: () => Promise<Row>,
        compare: (row: Row) => Record<string, [unknown, unknown]>,
        snapshot: (row: Row) => unknown,
        entityType = table,
      ): Promise<Row> {
        const existing = await find();
        if (existing) {
          const diffs = Object.entries(compare(existing)).filter(([, [a, b]]) => !same(a, b));
          if (diffs.length) {
            count(table, "mismatched");
            report.mismatches.push(`${table} ${existing.id}: ${diffs.map(([f]) => f).join(", ")} differ from the source (kept as in the database)`);
          } else count(table, "verified");
          return existing;
        }
        const row = await insert();
        count(table, "imported");
        await tx.insert(t.contentRevisions).values({
          entityType,
          entityId: row.id,
          version: 1,
          state: "published",
          data: snapshot(row),
          note: IMPORT_NOTE,
        });
        return row;
      }

      // ---------------------------------------------------------------- 1. images (static, in public/)
      for (const [key, img] of Object.entries(imageData) as [ImageKey, (typeof imageData)[ImageKey]][]) {
        const file = path.join(publicDir, img.src);
        const bytes = await readFile(file);
        const meta = await sharp(bytes).metadata();
        if (meta.width !== img.width || meta.height !== img.height)
          report.errors.push(`${img.src}: registry says ${img.width}×${img.height}, file is ${meta.width}×${meta.height}`);
        const values = {
          storage: "static" as const,
          storageKey: img.src,
          url: img.src,
          filename: path.basename(img.src),
          mimeType: mimeFromFormat(meta.format),
          byteSize: bytes.length,
          width: meta.width ?? null,
          height: meta.height ?? null,
          alt: img.alt,
          folder: path.dirname(img.src).split("/").pop() ?? "",
          sha256: createHash("sha256").update(bytes).digest("hex"),
          legacyKey: key,
        };
        const [existing] = await tx.select().from(t.mediaAssets).where(eq(t.mediaAssets.legacyKey, key));
        let status: "imported" | "verified" | "mismatched";
        let id: string;
        if (existing) {
          id = existing.id;
          const fields = ["storageKey", "url", "mimeType", "byteSize", "width", "height", "sha256"] as const;
          const diff = fields.filter((f) => existing[f] !== values[f]);
          status = diff.length ? "mismatched" : "verified";
          if (diff.length) report.mismatches.push(`media ${key}: ${diff.join(", ")} differ from public${img.src}`);
          count("media_assets", status);
        } else {
          [{ id }] = await tx.insert(t.mediaAssets).values(values).returning({ id: t.mediaAssets.id });
          status = "imported";
          count("media_assets", "imported");
        }
        media.set(key, id);
        report.images.push({ key, path: img.src, mediaId: id, width: values.width ?? 0, height: values.height ?? 0, bytes: values.byteSize, status });
        if (!img.alt) report.missingFields.push(`Image ${img.src}: no alt text on the original (decorative or not supplied)`);
      }
      // Site-wide images used by the layout itself.
      usages.push({ mediaId: m("logo"), entityType: "site", entityId: "layout", field: "logo" });
      usages.push({ mediaId: m("favicon"), entityType: "site", entityId: "layout", field: "favicon" });

      // ---------------------------------------------------------------- 2. settings
      const settings = {
        organisation: { name: site.name, description: site.description, locale: site.locale, lang: site.lang },
        contact: {
          phoneDisplay: contact.phoneDisplay,
          phoneHref: contact.phoneHref,
          whatsappHref: contact.whatsappHref,
          email: contact.email,
          emailHref: contact.emailHref,
          whatsappLead: whatsappBlock.lead,
          whatsappNumberDisplay: whatsappBlock.number,
          address: "",
        },
        social: { links: socialLinks.map((l) => ({ network: l.network, label: l.label, href: l.href })) },
        footer: {
          informationHeading: footer.informationHeading,
          quickLinksHeading: footer.quickLinksHeading,
          copyright: footer.copyright(2000).replace("2000", "{year}").replace(site.name, "{siteName}"),
        },
      } as const;
      report.missingFields.push("Contact address: not published on the original site (left empty)");
      for (const l of socialLinks) if (!l.href) report.missingFields.push(`Social link ${l.label}: no verified profile URL (renders as a non-navigating icon)`);
      for (const [key, value] of Object.entries(settings) as [keyof typeof settings, unknown][]) {
        const parsed = settingSchemas[key].parse(value);
        const [existing] = await tx.select().from(t.siteSettings).where(eq(t.siteSettings.key, key));
        if (existing) {
          if (same(existing.value, parsed)) count("site_settings", "verified");
          else {
            count("site_settings", "mismatched");
            report.mismatches.push(`site_settings ${key} differs from the source (kept as in the database)`);
          }
        } else {
          await tx.insert(t.siteSettings).values({ key, value: parsed });
          await tx.insert(t.contentRevisions).values({ entityType: "site_settings", entityId: key, version: 1, state: "published", data: parsed, note: IMPORT_NOTE });
          count("site_settings", "imported");
        }
      }

      // ---------------------------------------------------------------- 3. pages, sections, SEO
      type PageDef = {
        key: string;
        path: string;
        title: string;
        seo: { title: string; description?: string; robotsIndex?: boolean };
        sections: { key: string; type: SectionType; data: unknown }[];
      };
      const pageDefs: PageDef[] = [
        {
          key: "home",
          path: "/",
          title: home.title,
          seo: { title: home.title },
          sections: [
            { key: "search", type: "landing-search", data: landing.menu.search },
            { key: "cta", type: "landing-cta", data: landing.cta },
            { key: "settings", type: "landing-settings", data: { slideInterval: landing.slideInterval } },
          ],
        },
        {
          key: "about",
          path: "/about",
          title: about.title,
          seo: { title: about.title, description: about.team.text },
          sections: [
            { key: "intro", type: "about-intro", data: about.intro },
            {
              key: "mission",
              type: "about-mission",
              data: {
                award: { imageId: m(about.award.image as ImageKey), caption: about.award.caption },
                items: about.accordion.map((a) => ({ title: a.title, paragraphs: [...(a.paragraphs ?? [])], list: [...(a.list ?? [])] })),
              },
            },
            { key: "why-choose-us", type: "why-choose-us", data: home.whyChooseUs },
            { key: "counters", type: "counters", data: { backgroundId: m(home.counters.background as ImageKey) } },
            { key: "team", type: "team", data: { heading: about.team.heading, text: about.team.text, buttonLabel: about.team.buttonLabel } },
            { key: "clients", type: "clients", data: { heading: clients.heading, logoIds: clients.logos.map((k) => m(k)) } },
          ],
        },
        {
          key: "services",
          path: "/services",
          title: servicesContent.title,
          seo: { title: servicesContent.title, description: servicesContent.whatWeOffer.heading },
          sections: [
            { key: "hero", type: "services-hero", data: { imageId: m(servicesContent.hero.image as ImageKey), heading: servicesContent.hero.heading } },
            {
              key: "what-we-offer",
              type: "services-what-we-offer",
              data: { kicker: servicesContent.whatWeOffer.kicker, heading: servicesContent.whatWeOffer.heading, imageId: m(servicesContent.whatWeOffer.image as ImageKey) },
            },
            {
              key: "key-focus",
              type: "services-key-focus",
              data: {
                kicker: servicesContent.keyFocus.kicker,
                heading: servicesContent.keyFocus.heading,
                imageId: m(servicesContent.keyFocus.image as ImageKey),
                items: servicesContent.keyFocus.items.map((i) => ({ number: i.number, title: i.title, paragraphs: [...i.paragraphs] })),
              },
            },
            {
              key: "get-a-copy",
              type: "services-get-a-copy",
              data: {
                kicker: servicesContent.getACopy.kicker,
                headingBefore: servicesContent.getACopy.headingBefore,
                animatedWords: [...servicesContent.getACopy.animatedWords],
                headingAfter: servicesContent.getACopy.headingAfter,
                carouselIds: servicesContent.getACopy.carousel.map((k) => m(k)),
              },
            },
            { key: "features", type: "features", data: { items: home.features } },
            {
              key: "who-we-are",
              type: "who-we-are",
              data: { kicker: home.whoWeAre.kicker, heading: home.whoWeAre.heading, text: home.whoWeAre.text, imageId: m(home.whoWeAre.image), button: home.whoWeAre.button },
            },
            {
              key: "offer-cards",
              type: "offer-cards",
              data: {
                kicker: home.whatWeOffer.kicker,
                heading: home.whatWeOffer.heading,
                cards: home.whatWeOffer.cards.map((c) => ({ imageId: m(c.image), title: c.title, text: c.text })),
              },
            },
            {
              key: "book-session",
              type: "book-session",
              data: {
                kicker: home.bookSession.kicker,
                heading: home.bookSession.heading,
                text: home.bookSession.text,
                imageId: m(home.bookSession.image),
                button: home.bookSession.button,
              },
            },
          ],
        },
        {
          key: "vineyard-insights",
          path: "/vineyard-insights",
          title: insights.title,
          seo: { title: insights.title },
          sections: [{ key: "listing", type: "insights-listing", data: insights }],
        },
        {
          key: "publications",
          path: "/publications",
          title: publications.title,
          seo: { title: publications.title, description: publications.description },
          sections: [{ key: "intro", type: "publications-intro", data: publications }],
        },
        {
          key: "contact",
          path: "/contact",
          title: "Contact",
          seo: { title: "Contact" },
          sections: [
            { key: "page", type: "contact-page", data: contactPage },
            { key: "form", type: "contact-form", data: contactForm },
          ],
        },
        { key: "search", path: "/search", title: "Search", seo: { title: "Search", robotsIndex: false }, sections: [] },
      ];

      for (const def of pageDefs) {
        const page = await upsert(
          "pages",
          async () => (await tx.select().from(t.pages).where(eq(t.pages.key, def.key)))[0],
          async () => (await tx.insert(t.pages).values({ key: def.key, path: def.path, title: def.title, status: "published", publishedAt: now }).returning())[0],
          (row) => ({ path: [row.path, def.path], title: [row.title, def.title] }),
          (row) => ({ key: row.key, path: row.path, title: row.title }),
        );
        await upsert(
          "seo_metadata",
          async () => (await tx.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, "page"), eq(t.seoMetadata.entityId, page.id))))[0],
          async () =>
            (
              await tx
                .insert(t.seoMetadata)
                .values({ entityType: "page", entityId: page.id, title: def.seo.title, description: def.seo.description ?? null, robotsIndex: def.seo.robotsIndex ?? true })
                .returning()
            )[0],
          (row) => ({ title: [row.title, def.seo.title], description: [row.description, def.seo.description ?? null], robotsIndex: [row.robotsIndex, def.seo.robotsIndex ?? true] }),
          (row) => ({ title: row.title, description: row.description, robotsIndex: row.robotsIndex }),
        );
        if (!def.seo.description) report.missingFields.push(`SEO description for ${def.path}: none on the current site (the site-wide description is used)`);

        for (const [position, s] of def.sections.entries()) {
          const data = parseSection(s.type, JSON.parse(JSON.stringify(s.data)));
          const section = await upsert(
            "page_sections",
            async () => (await tx.select().from(t.pageSections).where(and(eq(t.pageSections.pageId, page.id), eq(t.pageSections.key, s.key))))[0],
            async () =>
              (
                await tx
                  .insert(t.pageSections)
                  .values({ pageId: page.id, key: s.key, type: s.type, position, data, status: "published", publishedAt: now })
                  .returning()
              )[0],
            (row) => ({ type: [row.type, s.type], position: [row.position, position], data: [row.data, data] }),
            (row) => ({ key: row.key, type: row.type, position: row.position, visible: row.visible, data: row.data }),
          );
          for (const ref of sectionMediaRefs(data)) usages.push({ mediaId: ref.id, entityType: "page_sections", entityId: section.id, field: ref.field });
        }
      }

      // ---------------------------------------------------------------- 4. home slides
      for (const [position, slide] of home.hero.slides.entries()) {
        const focus = landing.slides[position]?.focus ?? "50% 50%";
        const values = {
          position,
          imageId: m(slide.image),
          kicker: slide.kicker,
          heading: slide.heading,
          headingBold: slide.headingBold,
          overlay: slide.overlay,
          focus,
          buttons: slide.buttons.map((b) => ({ label: b.label, href: b.href })),
        };
        const row = await upsert(
          "homepage_slides",
          async () => (await tx.select().from(t.homepageSlides).where(eq(t.homepageSlides.position, position)))[0],
          async () => (await tx.insert(t.homepageSlides).values({ ...values, status: "published", publishedAt: now }).returning())[0],
          (r) => ({ imageId: [r.imageId, values.imageId], kicker: [r.kicker, values.kicker], heading: [r.heading, values.heading], focus: [r.focus, values.focus] }),
          (r) => ({ ...values, imageId: r.imageId, enabled: r.enabled }),
        );
        usages.push({ mediaId: values.imageId, entityType: "homepage_slides", entityId: row.id, field: "imageId" });
      }

      // ---------------------------------------------------------------- 5. counters
      for (const [position, c] of home.counters.items.entries()) {
        const values = { position, iconId: m(c.icon), value: c.value, label: c.label };
        const row = await upsert(
          "counters",
          async () => (await tx.select().from(t.counters).where(eq(t.counters.position, position)))[0],
          async () => (await tx.insert(t.counters).values({ ...values, status: "published", publishedAt: now }).returning())[0],
          (r) => ({ value: [r.value, values.value], label: [r.label, values.label], iconId: [r.iconId, values.iconId] }),
          (r) => ({ ...values, visible: r.visible }),
        );
        usages.push({ mediaId: values.iconId, entityType: "counters", entityId: row.id, field: "iconId" });
      }

      // ---------------------------------------------------------------- 6. services (What we offer grid)
      for (const [position, s] of servicesContent.whatWeOffer.items.entries()) {
        const values = { slug: slugify(s.title), position, icon: s.icon, title: s.title, summary: JSON.parse(JSON.stringify(s.text)) };
        await upsert(
          "services",
          async () => (await tx.select().from(t.services).where(eq(t.services.slug, values.slug)))[0],
          async () => (await tx.insert(t.services).values({ ...values, status: "published", publishedAt: now }).returning())[0],
          (r) => ({ title: [r.title, values.title], icon: [r.icon, values.icon], summary: [r.summary, values.summary], position: [r.position, position] }),
          (r) => ({ ...values, details: r.details, imageId: r.imageId, buttonLabel: r.buttonLabel, buttonHref: r.buttonHref }),
        );
      }

      // ---------------------------------------------------------------- 7. team (About only)
      const networkOf = { facebook: "facebook", twitter: "x", linkedin: "linkedin" } as const;
      for (const [position, member] of about.team.members.entries()) {
        const values = {
          position,
          name: member.name,
          role: member.role,
          photoId: m(member.image),
          bioParagraphs: [...member.bio.paragraphs],
          bioList: [...member.bio.list],
        };
        const row = await upsert(
          "team_members",
          async () => (await tx.select().from(t.teamMembers).where(eq(t.teamMembers.name, member.name)))[0],
          async () => (await tx.insert(t.teamMembers).values({ ...values, status: "published", publishedAt: now }).returning())[0],
          (r) => ({ role: [r.role, values.role], photoId: [r.photoId, values.photoId], bioParagraphs: [r.bioParagraphs, values.bioParagraphs], bioList: [r.bioList, values.bioList] }),
          (r) => ({ ...values, visible: r.visible, links: Object.entries(member.social).map(([k, url]) => ({ network: networkOf[k as keyof typeof networkOf], url })) }),
        );
        usages.push({ mediaId: values.photoId, entityType: "team_members", entityId: row.id, field: "photoId" });
        for (const [k, url] of Object.entries(member.social) as [keyof typeof networkOf, string][]) {
          const network = networkOf[k];
          const [link] = await tx
            .select()
            .from(t.teamMemberLinks)
            .where(and(eq(t.teamMemberLinks.memberId, row.id), eq(t.teamMemberLinks.network, network)));
          if (!link) {
            await tx.insert(t.teamMemberLinks).values({ memberId: row.id, network, url });
            count("team_member_links", "imported");
          } else if (link.url === url) count("team_member_links", "verified");
          else {
            count("team_member_links", "mismatched");
            report.mismatches.push(`team_member_links ${member.name} ${network} differs (kept as in the database)`);
          }
        }
        if (!Object.keys(member.social).length) report.missingFields.push(`Team member ${member.name}: no social profiles of their own (none invented)`);
      }

      // ---------------------------------------------------------------- 8. insights
      const categoryIds = new Map<string, string>();
      for (const a of articles) {
        const slug = slugify(a.category);
        if (categoryIds.has(slug)) continue;
        const [existing] = await tx.select().from(t.articleCategories).where(eq(t.articleCategories.slug, slug));
        if (existing) {
          categoryIds.set(slug, existing.id);
          count("article_categories", existing.name === a.category ? "verified" : "mismatched");
        } else {
          const [row] = await tx.insert(t.articleCategories).values({ slug, name: a.category }).returning();
          categoryIds.set(slug, row.id);
          count("article_categories", "imported");
        }
      }
      for (const a of articles) {
        const values = {
          slug: a.slug,
          title: a.title,
          categoryId: categoryIds.get(slugify(a.category))!,
          excerpt: a.introHtml,
          body: htmlParagraphsToDoc(a.bodyHtml),
          imageId: m(a.image),
          hits: a.hits,
          ratingCount: a.ratingCount,
        };
        const row = await upsert(
          "articles",
          async () => (await tx.select().from(t.articles).where(eq(t.articles.slug, a.slug)))[0],
          async () => (await tx.insert(t.articles).values({ ...values, status: "published", publishedAt: new Date(a.published) }).returning())[0],
          (r) => ({ title: [r.title, values.title], excerpt: [r.excerpt, values.excerpt], body: [r.body, values.body], publishedAt: [r.publishedAt, new Date(a.published)] }),
          (r) => ({ ...values, author: r.author, publishedAt: r.publishedAt }),
        );
        usages.push({ mediaId: values.imageId, entityType: "articles", entityId: row.id, field: "imageId" });
        await upsert(
          "seo_metadata",
          async () => (await tx.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, "article"), eq(t.seoMetadata.entityId, row.id))))[0],
          async () => (await tx.insert(t.seoMetadata).values({ entityType: "article", entityId: row.id, title: a.title }).returning())[0],
          (r) => ({ title: [r.title, a.title] }),
          (r) => ({ title: r.title }),
        );
        report.missingFields.push(`Article "${a.title}": no author on the original (left empty)`);
      }

      // ---------------------------------------------------------------- 9. publications
      for (const [position, b] of books.entries()) {
        const values = {
          slug: b.slug,
          position,
          title: b.title,
          shortTitle: b.shortTitle,
          author: b.author,
          coverId: b.cover ? m(b.cover as ImageKey) : null,
          coverAlt: b.coverAlt,
          tagline: b.tagline,
          quote: bookQuote.parse(b.quote),
          overview: bookOverview.parse(JSON.parse(JSON.stringify(b.overview))),
          excerpt: [...b.excerpt],
          formats: bookFormats.parse(b.formats),
          amazonUrl: b.amazonUrl,
        };
        const row = await upsert(
          "books",
          async () => (await tx.select().from(t.books).where(eq(t.books.slug, b.slug)))[0],
          async () => (await tx.insert(t.books).values({ ...values, status: "published", publishedAt: now }).returning())[0],
          (r) => ({ title: [r.title, values.title], tagline: [r.tagline, values.tagline], overview: [r.overview, values.overview], quote: [r.quote, values.quote], coverId: [r.coverId, values.coverId], amazonUrl: [r.amazonUrl, values.amazonUrl] }),
          () => values,
        );
        if (values.coverId) usages.push({ mediaId: values.coverId, entityType: "books", entityId: row.id, field: "coverId" });
        else report.missingFields.push(`Book "${b.title}": no cover photo (a typographic cover is drawn)`);
        if (!b.author) report.missingFields.push(`Book "${b.title}": author not confirmed (no byline shown)`);
        for (const f of ["hardcopy", "ebook"] as const) if (b.formats[f].price === null) report.missingFields.push(`Book "${b.title}": ${f} price not set ("Price on request")`);
        await upsert(
          "seo_metadata",
          async () => (await tx.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, "book"), eq(t.seoMetadata.entityId, row.id))))[0],
          async () => (await tx.insert(t.seoMetadata).values({ entityType: "book", entityId: row.id, title: b.title, description: b.tagline }).returning())[0],
          (r) => ({ title: [r.title, b.title], description: [r.description, b.tagline] }),
          (r) => ({ title: r.title, description: r.description }),
        );
      }

      // ---------------------------------------------------------------- 10. navigation
      const navDefs: { menu: "main" | "footer" | "landing"; items: readonly { label: string; href: string }[]; withChildren: boolean }[] = [
        { menu: "main", items: mainNav, withChildren: true },
        { menu: "footer", items: footerNav, withChildren: false },
        { menu: "landing", items: landing.menu.items, withChildren: true },
      ];
      for (const def of navDefs) {
        for (const [position, item] of def.items.entries()) {
          const parent = await upsert(
            "navigation_items",
            async () =>
              (
                await tx
                  .select()
                  .from(t.navigationItems)
                  .where(and(eq(t.navigationItems.menu, def.menu), isNull(t.navigationItems.parentId), eq(t.navigationItems.position, position)))
              )[0],
            async () =>
              (await tx.insert(t.navigationItems).values({ menu: def.menu, position, label: item.label, href: item.href, status: "published", publishedAt: now }).returning())[0],
            (r) => ({ label: [r.label, item.label], href: [r.href, item.href] }),
            (r) => ({ menu: r.menu, position, label: item.label, href: item.href, external: false, enabled: true }),
          );
          if (!def.withChildren) continue;
          for (const [childPos, child] of (subNav[item.href] ?? []).entries()) {
            const external = Boolean(child.external);
            await upsert(
              "navigation_items",
              async () =>
                (await tx.select().from(t.navigationItems).where(and(eq(t.navigationItems.parentId, parent.id), eq(t.navigationItems.position, childPos))))[0],
              async () =>
                (
                  await tx
                    .insert(t.navigationItems)
                    .values({ menu: def.menu, parentId: parent.id, position: childPos, label: child.label, href: child.href, external, status: "published", publishedAt: now })
                    .returning()
                )[0],
              (r) => ({ label: [r.label, child.label], href: [r.href, child.href], external: [r.external, external] }),
              (r) => ({ menu: r.menu, parentId: parent.id, position: childPos, label: child.label, href: child.href, external, enabled: true }),
            );
          }
        }
      }

      // ---------------------------------------------------------------- 11. media usages
      for (const u of usages) {
        const inserted = await tx.insert(t.mediaUsages).values(u).onConflictDoNothing().returning();
        if (inserted.length) report.usages++;
      }

      report.notImported.push(
        "Search page wording (lib/content/search.ts): interface text built by functions (result counts); stays in code.",
        "Contact form validation limits are also enforced in code (lib/contact/schema.ts); the imported section holds the displayed labels and messages.",
        "site.url (canonical origin) is deployment configuration, not content; stays in lib/site.ts.",
      );

      await tx.insert(t.activityLogs).values({
        action: options.dryRun ? "content.import.dry_run" : "content.import",
        summary: `Content import: ${Object.entries(report.tables)
          .map(([k, v]) => `${k} +${v.imported}/=${v.verified}/≠${v.mismatched}`)
          .join(", ")}`,
      });

      if (options.dryRun) throw new DryRunRollback();
    });
  } catch (e) {
    if (!(e instanceof DryRunRollback)) report.errors.push(e instanceof Error ? e.message : String(e));
  }
  report.finishedAt = new Date().toISOString();
  return report;
}

export type { Tx };
