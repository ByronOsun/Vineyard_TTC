import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { about } from "@/lib/content/about";
import { books } from "@/lib/content/books";
import { home } from "@/lib/content/home";
import { articles } from "@/lib/content/insights";
import { services as servicesContent } from "@/lib/content/services";
import imageData from "@/lib/image-data.json";
import { subNav } from "@/lib/nav";
import { contact, footerNav, mainNav } from "@/lib/site";
import { docToPlainText, type Doc } from "@/lib/cms/migration/html-to-doc";
import { importContent } from "@/lib/cms/migration/import";
import { parseSection, type SectionType } from "@/lib/cms/schemas";
import * as t from "@/lib/db/schema";
import type { Database } from "@/lib/db/client";
import { resetTestDatabase } from "./helpers";

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];

beforeAll(async () => {
  ({ db, sql } = await resetTestDatabase());
});
afterAll(async () => {
  await sql?.end();
});

const stripTags = (h: string) => h.replace(/<[^>]+>/g, "");

describe("migrations", () => {
  it("create all 22 CMS tables with their constraints", async () => {
    const tables = await sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`;
    expect(tables.map((r) => r.table_name)).toEqual(
      [
        "activity_logs",
        "admin_sessions",
        "admin_users",
        "article_categories",
        "articles",
        "book_orders",
        "books",
        "contact_enquiries",
        "content_revisions",
        "counters",
        "homepage_slides",
        "login_attempts",
        "media_assets",
        "media_usages",
        "navigation_items",
        "page_sections",
        "pages",
        "seo_metadata",
        "services",
        "site_settings",
        "team_member_links",
        "team_members",
      ].sort(),
    );
  });

  it("enforce constraints: lower-case admin email, https social links, order quantity", async () => {
    await expect(db.insert(t.adminUsers).values({ email: "Admin@Example.com", name: "A", passwordHash: "x", role: "editor" })).rejects.toThrow();
    const [member] = await db.insert(t.teamMembers).values({ position: 99, name: "Constraint Test", role: "R" }).returning();
    await expect(db.insert(t.teamMemberLinks).values({ memberId: member.id, network: "x", url: "http://insecure.example" })).rejects.toThrow();
    await db.delete(t.teamMembers).where(eq(t.teamMembers.id, member.id));
    await expect(
      db.insert(t.bookOrders).values({ bookTitle: "B", format: "ebook", quantity: 0, name: "N", email: "e@x.co", phone: "0700000000" }),
    ).rejects.toThrow();
  });
});

describe("content import", () => {
  it("a dry run reports everything and writes nothing", async () => {
    const report = await importContent(db, { dryRun: true });
    expect(report.errors).toEqual([]);
    expect(report.tables.media_assets.imported).toBe(29);
    const [{ n }] = await sql`select count(*)::int as n from media_assets`;
    expect(n).toBe(0);
  });

  it("imports every record on the first run, without errors or mismatches", async () => {
    const report = await importContent(db);
    expect(report.errors).toEqual([]);
    expect(report.mismatches).toEqual([]);
    const imported = Object.fromEntries(Object.entries(report.tables).map(([k, v]) => [k, v.imported]));
    expect(imported).toEqual({
      media_assets: 29,
      site_settings: 4,
      pages: 7,
      seo_metadata: 12,
      page_sections: 21,
      homepage_slides: 2,
      counters: 4,
      services: 4,
      team_members: 3,
      team_member_links: 4,
      article_categories: 1,
      articles: 1,
      books: 4,
      navigation_items: 44,
    });
  });

  it("is idempotent: a second run imports nothing and verifies every record", async () => {
    const report = await importContent(db);
    expect(report.errors).toEqual([]);
    for (const [table, v] of Object.entries(report.tables)) {
      expect(v.imported, table).toBe(0);
      expect(v.mismatched, table).toBe(0);
    }
    expect(report.usages).toBe(0);
  });

  it("never overwrites CMS edits: a changed record is reported as a mismatch and kept", async () => {
    await db.update(t.counters).set({ value: 31 }).where(eq(t.counters.position, 0));
    const report = await importContent(db);
    expect(report.tables.counters.mismatched).toBe(1);
    const [row] = await db.select().from(t.counters).where(eq(t.counters.position, 0));
    expect(row.value).toBe(31);
    await db.update(t.counters).set({ value: home.counters.items[0].value }).where(eq(t.counters.position, 0));
  });
});

describe("imported content equals the site content", () => {
  it("images: same files, paths, sizes and checksums, mapped by their registry key", async () => {
    const rows = await db.select().from(t.mediaAssets);
    expect(rows).toHaveLength(Object.keys(imageData).length);
    for (const [key, img] of Object.entries(imageData)) {
      const row = rows.find((r) => r.legacyKey === key)!;
      expect(row, key).toBeDefined();
      expect(row.storage).toBe("static");
      expect(row.url).toBe(img.src);
      expect([row.width, row.height]).toEqual([img.width, img.height]);
      const bytes = readFileSync(path.join("public", img.src));
      expect(row.byteSize).toBe(bytes.length);
      expect(row.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
      expect(row.alt).toBe(img.alt);
    }
  });

  it("images in use cannot be deleted (media_usages restricts deletion)", async () => {
    const [hero] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.legacyKey, "heroSlide1"));
    await expect(db.delete(t.mediaAssets).where(eq(t.mediaAssets.id, hero.id))).rejects.toThrow();
    const used = await db.select().from(t.mediaUsages).where(eq(t.mediaUsages.mediaId, hero.id));
    expect(used.map((u) => u.entityType).sort()).toEqual(["homepage_slides", "page_sections"]);
  });

  it("every page section validates against its schema", async () => {
    for (const s of await db.select().from(t.pageSections)) expect(() => parseSection(s.type as SectionType, s.data), s.key).not.toThrow();
  });

  it("home slides, counters, services, team and books match the source", async () => {
    const slides = await db.select().from(t.homepageSlides).orderBy(t.homepageSlides.position);
    expect(slides.map((s) => [s.kicker, s.heading, s.headingBold])).toEqual(home.hero.slides.map((s) => [s.kicker, s.heading, s.headingBold]));

    const counters = await db.select().from(t.counters).orderBy(t.counters.position);
    expect(counters.map((c) => [c.value, c.label])).toEqual(home.counters.items.map((c) => [c.value, c.label]));

    const services = await db.select().from(t.services).orderBy(t.services.position);
    expect(services.map((s) => [s.title, s.summary])).toEqual(servicesContent.whatWeOffer.items.map((s) => [s.title, JSON.parse(JSON.stringify(s.text))]));

    const team = await db.select().from(t.teamMembers).orderBy(t.teamMembers.position);
    expect(team.map((m) => [m.name, m.role, m.bioParagraphs, m.bioList])).toEqual(about.team.members.map((m) => [m.name, m.role, m.bio.paragraphs, m.bio.list]));
    const links = await db.select().from(t.teamMemberLinks);
    expect(links).toHaveLength(4);
    expect(links.every((l) => l.url.startsWith("https://"))).toBe(true);

    const bookRows = await db.select().from(t.books).orderBy(t.books.position);
    expect(bookRows.map((b) => [b.slug, b.title, b.author, b.tagline])).toEqual(books.map((b) => [b.slug, b.title, b.author, b.tagline]));
    expect(bookRows[0].overview).toEqual(JSON.parse(JSON.stringify(books[0].overview)));
  });

  it("the article keeps its full text, bold run, date, hits and image", async () => {
    const [row] = await db.select().from(t.articles);
    const a = articles[0];
    expect(row.slug).toBe(a.slug);
    expect(row.publishedAt?.toISOString()).toBe(new Date(a.published).toISOString());
    expect([row.hits, row.ratingCount]).toEqual([a.hits, a.ratingCount]);
    expect(docToPlainText(row.body as Doc)).toBe(a.bodyHtml.map(stripTags).join("\n\n"));
    const boldRuns = JSON.stringify(row.body).match(/"marks":\[\{"type":"bold"\}\]/g) ?? [];
    expect(boldRuns).toHaveLength(1);
  });

  it("navigation: main menu with its dropdowns, footer links and the home-screen menu", async () => {
    const top = (menu: "main" | "footer" | "landing") =>
      db
        .select()
        .from(t.navigationItems)
        .where(and(eq(t.navigationItems.menu, menu), isNull(t.navigationItems.parentId)))
        .orderBy(t.navigationItems.position);
    expect((await top("main")).map((i) => [i.label, i.href])).toEqual(mainNav.map((i) => [i.label, i.href]));
    expect((await top("footer")).map((i) => [i.label, i.href])).toEqual(footerNav.map((i) => [i.label, i.href]));
    const about = (await top("main")).find((i) => i.href === "/about")!;
    const children = await db.select().from(t.navigationItems).where(eq(t.navigationItems.parentId, about.id)).orderBy(t.navigationItems.position);
    expect(children.map((c) => c.href)).toEqual(subNav["/about"].map((c) => c.href));
    const whatsapp = await db.select().from(t.navigationItems).where(eq(t.navigationItems.href, contact.whatsappHref));
    expect(whatsapp.length).toBeGreaterThan(0);
    expect(whatsapp.every((w) => w.external)).toBe(true);
  });

  it("every imported row has revision 1 as its history baseline", async () => {
    const [{ n }] = await sql`select count(*)::int as n from content_revisions where version = 1 and state = 'published'`;
    const [{ m }] = await sql`select count(*)::int as m from content_revisions`;
    expect(n).toBe(m);
    expect(n).toBeGreaterThan(100);
  });
});

describe("production safety", () => {
  it("db:migrate refuses a remote database without --production and the confirmation variable", () => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/cms/db-migrate.ts"], {
      env: { ...process.env, DATABASE_URL: "postgres://user:pass@ep-example.neon.tech/neondb?sslmode=require", CMS_CONFIRM_PRODUCTION_MIGRATION: "" },
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("Refusing to migrate the remote database");
  });

  it("cms:import refuses a remote database", () => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/cms/import-content.ts"], {
      env: { ...process.env, DATABASE_URL: "postgres://user:pass@ep-example.neon.tech/neondb?sslmode=require" },
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("Refusing to import into the remote database");
  });
});
