import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdmin, createSession, type AdminIdentity } from "@/lib/auth/service";
import { importContent } from "@/lib/cms/migration/import";
import { getWorkingCopy, publish, unpublish } from "@/lib/cms/publishing";
import { readAbout, readArticles, readInsights, readNextScheduled, readPublications, readPublishedSlugs, readServices } from "@/lib/cms/read";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { resetTestDatabase, testDatabaseUrl } from "./helpers";

const jar = new Map<string, string>();
const refreshed: string[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.41" }),
  draftMode: async () => ({ isEnabled: false, enable: () => {}, disable: () => {} }),
}));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), connection: async () => {} }));
vi.mock("next/cache", async (importOriginal) => ({ ...(await importOriginal<object>()), updateTag: (tag: string) => void refreshed.push(tag) }));

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];
let admin: AdminIdentity;
const idle = { status: "idle" } as const;
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  ({ db, sql } = await resetTestDatabase());
  expect((await importContent(db)).errors).toEqual([]);
  admin = await createAdmin(db, { email: "admin@example.com", name: "Admin", password: "river stones sing at dawn" }, null, { log2N: 12, r: 8, p: 1 });
});
afterAll(async () => {
  await sql?.end();
});
beforeEach(async () => {
  const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
  jar.clear();
  jar.set(SESSION_COOKIE, (await createSession(db, admin.id, {})).token);
  refreshed.length = 0;
});

const actions = () => import("@/lib/cms/editor-actions");
const newId = async (type: string) => {
  const r = await (await actions()).createItemAction(idle, form({ type }));
  expect(r).toMatchObject({ status: "success" });
  return (r as { id: string }).id;
};
const draft = async (type: Parameters<typeof getWorkingCopy>[1], id: string, change: Record<string, unknown>) => {
  const { snapshot } = await getWorkingCopy(db, type, id);
  return (await actions()).saveDraftAction(idle, form({ type, id, json: JSON.stringify({ ...snapshot, ...change }) }));
};
const publishIt = async (type: string, id: string) => (await actions()).publishManyAction(idle, form({ type, ids: JSON.stringify([id]) }));

describe("services", () => {
  it("adds a service as an unpublished item at the end, then publishes it into the grid", async () => {
    const id = await newId("services");
    expect((await readServices(db)).whatWeOffer?.items).toHaveLength(4);
    expect(await draft("services", id, { title: "Group Therapy", icon: "bullhorn", summary: ["Support in ", { b: "groups" }, "."] })).toMatchObject({ status: "success" });
    expect(await publishIt("services", id)).toMatchObject({ status: "success" });
    const items = (await readServices(db)).whatWeOffer!.items;
    expect(items.at(-1)).toEqual({ icon: "bullhorn", title: "Group Therapy", text: ["Support in ", { b: "groups" }, "."] });
    expect(refreshed).toContain("cms:services");
  });

  it("refuses an icon the page cannot show", async () => {
    const [s] = await db.select().from(t.services).limit(1);
    expect(await draft("services", s.id, { icon: "skull" })).toMatchObject({ status: "error", message: expect.stringMatching(/icon/) });
  });

  it("deletes only what is not on the website", async () => {
    const { deleteItemAction } = await actions();
    const [live] = await db.select().from(t.services).where(eq(t.services.status, "published")).limit(1);
    expect(await deleteItemAction(idle, form({ type: "services", id: live.id }))).toMatchObject({ status: "error", message: expect.stringMatching(/Unpublish it first/) });
    const id = await newId("services");
    expect(await deleteItemAction(idle, form({ type: "services", id }))).toMatchObject({ status: "success" });
    expect(await db.select().from(t.services).where(eq(t.services.id, id))).toHaveLength(0);
  });
});

describe("team members and counters", () => {
  it("adds a member with profile links; they appear on the About page only once published", async () => {
    const id = await newId("team_members");
    expect((await readAbout(db)).team?.members.map((m) => m.name)).not.toContain("New team member");
    expect(await draft("team_members", id, { name: "Jane Wanjiru", role: "Counsellor", links: [{ network: "linkedin", url: "https://www.linkedin.com/in/example", enabled: true }] })).toMatchObject({ status: "success" });
    expect((await readAbout(db, { preview: true })).team?.members.at(-1)).toMatchObject({ name: "Jane Wanjiru", social: { linkedin: "https://www.linkedin.com/in/example" } });
    await publishIt("team_members", id);
    expect((await readAbout(db)).team?.members.at(-1)).toMatchObject({ name: "Jane Wanjiru", role: "Counsellor", social: { linkedin: "https://www.linkedin.com/in/example" } });
  });

  it("refuses insecure profile links and a missing photo", async () => {
    const [m] = await db.select().from(t.teamMembers).limit(1);
    expect(await draft("team_members", m.id, { links: [{ network: "x", url: "http://x.com/a", enabled: true }] })).toMatchObject({ status: "error" });
    expect(await draft("team_members", m.id, { photoId: null })).toMatchObject({ status: "error", message: expect.stringMatching(/photoId/) });
  });

  it("hides a counter and changes a number", async () => {
    const counters = await db.select().from(t.counters).orderBy(t.counters.position);
    await draft("counters", counters[0].id, { visible: false });
    await draft("counters", counters[1].id, { value: 12 });
    await (await actions()).publishManyAction(idle, form({ type: "counters", ids: JSON.stringify([counters[0].id, counters[1].id]) }));
    const items = (await readAbout(db)).counters!.items;
    expect(items).toHaveLength(counters.length - 1);
    expect(items[0]).toMatchObject({ value: 12, label: counters[1].label });
  });
});

describe("Vineyard Insights", () => {
  it("creates an article as a draft with a unique temporary address", async () => {
    const a = await newId("articles");
    const b = await newId("articles");
    const rows = await db.select().from(t.articles).where(eq(t.articles.status, "draft"));
    expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining([a, b]));
    expect(new Set(rows.map((r) => r.slug)).size).toBe(rows.length);
    expect((await readArticles(db)).map((x) => x.slug)).not.toContain(rows[0].slug);
  });

  it("refuses an address another article uses", async () => {
    const [existing] = await db.select().from(t.articles).where(eq(t.articles.status, "published"));
    const id = await newId("articles");
    expect(await draft("articles", id, { slug: existing.slug })).toMatchObject({ status: "error", message: expect.stringMatching(/already used/) });
    expect(await draft("articles", id, { slug: "Not A Slug!" })).toMatchObject({ status: "error", message: expect.stringMatching(/slug/) });
  });

  it("cleans the article body to what the site can show", async () => {
    const id = await newId("articles");
    const body = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1, onclick: "x" }, content: [{ type: "text", text: "Title" }] },
        { type: "paragraph", attrs: { textAlign: "center", style: "color:red" }, content: [
          { type: "text", text: "Hello ", marks: [{ type: "bold" }, { type: "textStyle", attrs: { color: "red" } }] },
          { type: "text", text: "bad", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
          { type: "text", text: "good", marks: [{ type: "link", attrs: { href: "https://example.org", target: "_top" } }] },
        ] },
        { type: "codeBlock", content: [{ type: "text", text: "<script>alert(1)</script>" }] },
        { type: "image", attrs: { src: "javascript:alert(1)" } },
        { type: "image", attrs: { src: "/images/about/award.jpg", alt: "Award", onerror: "x" } },
      ],
    };
    expect(await draft("articles", id, { slug: "clean-test", title: "Clean", body })).toMatchObject({ status: "success" });
    expect((await getWorkingCopy(db, "articles", id)).snapshot.body).toEqual({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
        { type: "paragraph", attrs: { textAlign: "center" }, content: [
          { type: "text", text: "Hello ", marks: [{ type: "bold" }] },
          { type: "text", text: "bad" },
          { type: "text", text: "good", marks: [{ type: "link", attrs: { href: "https://example.org" } }] },
        ] },
        { type: "image", attrs: { src: "/images/about/award.jpg", alt: "Award" } },
      ],
    });
    expect(await draft("articles", id, { body: { type: "doc", content: [{ type: "paragraph" }] } })).toMatchObject({ status: "error", message: expect.stringMatching(/Write some text/) });
  });

  it("keeps a scheduled article off the site until its time, and shows that date", async () => {
    const id = await newId("articles");
    const at = new Date(Date.now() + 3 * 3600_000);
    await draft("articles", id, { slug: "scheduled-one", title: "Scheduled", excerpt: "Soon", publishAt: at.toISOString() });
    await publishIt("articles", id);
    const [row] = await db.select().from(t.articles).where(eq(t.articles.id, id));
    expect(row.status).toBe("published");
    expect((await readArticles(db)).map((a) => a.slug)).not.toContain("scheduled-one");
    expect((await readPublishedSlugs(db)).articles).not.toContain("scheduled-one");
    expect((await readArticles(db, { preview: true })).map((a) => a.slug)).toContain("scheduled-one");
    expect((await readNextScheduled(db))?.getTime()).toBe(at.getTime());
    // At the scheduled time it is listed first (newest), dated with the scheduled time.
    const later = new Date(at.getTime() + 1000);
    const listed = await readArticles(db, { now: later });
    expect(listed[0]).toMatchObject({ slug: "scheduled-one", published: at.toISOString() });
    expect((await readPublishedSlugs(db, later)).articles).toContain("scheduled-one");
    expect(await readNextScheduled(db, later)).toBeNull();
  });

  it("archives an article and leaves the listing as it was", async () => {
    const id = await newId("articles");
    await draft("articles", id, { slug: "to-archive", title: "To archive" });
    await publish(db, admin, "articles", id);
    expect((await readInsights(db)).articles.map((a) => a.slug)).toContain("to-archive");
    await unpublish(db, admin, "articles", id, { archive: true });
    expect((await readInsights(db)).articles.map((a) => a.slug)).not.toContain("to-archive");
    expect((await readInsights(db, { preview: true })).articles.map((a) => a.slug)).not.toContain("to-archive");
  });

  it("adds, renames and deletes categories", async () => {
    const { categoryAction } = await actions();
    expect(await categoryAction(idle, form({ op: "add", name: "Family Life" }))).toMatchObject({ status: "success" });
    expect(await categoryAction(idle, form({ op: "add", name: "family life" }))).toMatchObject({ status: "error", message: expect.stringMatching(/already/) });
    const [cat] = await db.select().from(t.articleCategories).where(eq(t.articleCategories.slug, "family-life"));
    const id = await newId("articles");
    await draft("articles", id, { slug: "family-article", title: "Family", categoryId: cat.id });
    await publish(db, admin, "articles", id);
    expect(await categoryAction(idle, form({ op: "rename", id: cat.id, name: "Family & Marriage" }))).toMatchObject({ status: "success" });
    expect((await readArticles(db)).find((a) => a.slug === "family-article")?.category).toBe("Family & Marriage");
    expect(refreshed).toContain("cms:articles");
    expect(await categoryAction(idle, form({ op: "delete", id: cat.id }))).toMatchObject({ status: "success" });
    expect((await readArticles(db)).find((a) => a.slug === "family-article")?.category).toBe("");
  });
});

describe("publications", () => {
  it("imports each book's Amazon address, and an edited one is public only once published", async () => {
    const { books: source } = await import("@/lib/content/books");
    const live = async () => Object.fromEntries((await readPublications(db)).books.map((b) => [b.slug, b.amazonUrl]));
    expect(await live()).toEqual(Object.fromEntries(source.map((b) => [b.slug, b.amazonUrl])));
    const [b] = await db.select().from(t.books).orderBy(t.books.position).limit(1);
    expect(await draft("books", b.id, { amazonUrl: "http://insecure.example/dp/1" })).toMatchObject({ status: "error", message: expect.stringMatching(/amazonUrl/) });
    expect(await draft("books", b.id, { amazonUrl: null })).toMatchObject({ status: "success" });
    expect((await live())[b.slug]).toBe(b.amazonUrl);
    await publishIt("books", b.id);
    expect((await live())[b.slug]).toBeNull();
    await draft("books", b.id, { amazonUrl: b.amazonUrl });
    await publishIt("books", b.id);
    expect((await live())[b.slug]).toBe(b.amazonUrl);
  });

  it("adds a book, sets its prices, publishes it and reorders the catalogue", async () => {
    const id = await newId("books");
    expect(await draft("books", id, { slug: "new-title", title: "A New Title", shortTitle: "New Title", formats: { hardcopy: { available: true, price: 1500 }, ebook: { available: false, price: null } } })).toMatchObject({ status: "success" });
    await publishIt("books", id);
    const books = (await readPublications(db)).books;
    expect(books.at(-1)).toMatchObject({ slug: "new-title", formats: { hardcopy: { available: true, price: 1500 }, ebook: { available: false, price: null } } });
    expect((await readPublishedSlugs(db)).books).toContain("new-title");
    const { moveItemAction } = await actions();
    const rows = await db.select().from(t.books).orderBy(t.books.position);
    await moveItemAction(idle, form({ type: "books", id: rows.at(-1)!.id, otherId: rows.at(-2)!.id }));
    await (await actions()).publishManyAction(idle, form({ type: "books", ids: JSON.stringify([rows.at(-1)!.id, rows.at(-2)!.id]) }));
    expect((await readPublications(db)).books.at(-2)?.slug).toBe("new-title");
  });

  it("refuses negative or fractional prices and duplicate addresses", async () => {
    const [b, other] = await db.select().from(t.books).orderBy(t.books.position).limit(2);
    expect(await draft("books", b.id, { formats: { hardcopy: { available: true, price: -5 }, ebook: { available: true, price: 10.5 } } })).toMatchObject({ status: "error" });
    expect(await draft("books", b.id, { slug: other.slug })).toMatchObject({ status: "error", message: expect.stringMatching(/already used/) });
  });

  it("keeps a published book until it is unpublished, and removes its SEO record when deleted", async () => {
    const { deleteItemAction } = await actions();
    const [b] = await db.select().from(t.books).where(eq(t.books.slug, "new-title"));
    expect(await deleteItemAction(idle, form({ type: "books", id: b.id }))).toMatchObject({ status: "error" });
    await (await actions()).saveSeoAction(idle, form({ kind: "book", entityId: b.id, json: JSON.stringify({ title: "A New Title", description: null, canonicalUrl: null, ogTitle: null, ogDescription: null, ogImageId: null, robotsIndex: true, robotsFollow: true }) }));
    await unpublish(db, admin, "books", b.id);
    expect(await deleteItemAction(idle, form({ type: "books", id: b.id }))).toMatchObject({ status: "success" });
    expect(await db.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, "book"), eq(t.seoMetadata.entityId, b.id)))).toHaveLength(0);
  });
});

describe("access", () => {
  it("refuses every Stage 6 action without a session", async () => {
    jar.clear();
    const { createItemAction, deleteItemAction, categoryAction } = await actions();
    for (const [action, f] of [
      [createItemAction, form({ type: "articles" })],
      [deleteItemAction, form({ type: "articles", id: "x" })],
      [categoryAction, form({ op: "add", name: "X" })],
    ] as const)
      expect(await action(idle, f)).toMatchObject({ status: "error", message: expect.stringMatching(/session/) });
    expect(await db.select().from(t.articleCategories).where(eq(t.articleCategories.name, "X"))).toHaveLength(0);
  });

  it("does not let an unknown type be created or deleted", async () => {
    const { createItemAction, deleteItemAction } = await actions();
    expect(await createItemAction(idle, form({ type: "admin_users" }))).toMatchObject({ status: "error", message: "Invalid request." });
    expect(await deleteItemAction(idle, form({ type: "pages", id: "x" }))).toMatchObject({ status: "error" });
  });
});

