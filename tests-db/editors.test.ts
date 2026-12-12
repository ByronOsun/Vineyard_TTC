import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdmin, createSession, type AdminIdentity } from "@/lib/auth/service";
import { importContent } from "@/lib/cms/migration/import";
import { getWorkingCopy } from "@/lib/cms/publishing";
import { readHome, readNavigation, readSeo } from "@/lib/cms/read";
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
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.40" }),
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

describe("saving drafts from the editors", () => {
  it("saves a valid draft and refuses broken or invalid input", async () => {
    const { saveDraftAction } = await import("@/lib/cms/editor-actions");
    const { snapshot } = await getWorkingCopy(db, "site_settings", "footer");
    const value = { ...(snapshot.value as object), quickLinksHeading: "Useful Links" };
    expect(await saveDraftAction(idle, form({ type: "site_settings", id: "footer", json: JSON.stringify({ value }) }))).toMatchObject({ status: "success" });
    expect(await saveDraftAction(idle, form({ type: "site_settings", id: "footer", json: "{not json" }))).toEqual({ status: "error", message: "Invalid request." });
    const bad = await saveDraftAction(idle, form({ type: "site_settings", id: "footer", json: JSON.stringify({ value: { ...value, copyright: " " } }) }));
    expect(bad).toMatchObject({ status: "error", message: expect.stringMatching(/Not saved.*copyright/) });
    expect(await saveDraftAction(idle, form({ type: "admin_users", id: admin.id, json: "{}" }))).toEqual({ status: "error", message: "Invalid request." });
  });

  it("refuses everything without a session", async () => {
    jar.clear();
    const { saveDraftAction, saveSeoAction, createItemAction } = await import("@/lib/cms/editor-actions");
    for (const action of [saveDraftAction, saveSeoAction, createItemAction])
      expect(await action(idle, form({ type: "site_settings", id: "footer", json: "{}" }))).toMatchObject({ status: "error", message: expect.stringMatching(/session/) });
  });
});

describe("menus", () => {
  it("adds a menu item that is not public until the menu is published", async () => {
    const { createItemAction, publishManyAction } = await import("@/lib/cms/editor-actions");
    const r = await createItemAction(idle, form({ type: "navigation_items", menu: "footer", json: JSON.stringify({ label: "Publications", href: "/publications", external: false, enabled: true }) }));
    expect(r.status).toBe("success");
    expect((await readNavigation(db)).footer.map((i) => i.label)).not.toContain("Publications");
    expect((await readNavigation(db, { preview: true })).footer.map((i) => i.label)).toContain("Publications");
    const [row] = await db.select().from(t.navigationItems).where(and(eq(t.navigationItems.menu, "footer"), eq(t.navigationItems.label, "Publications")));
    expect(row.position).toBe(4); // after the four existing links
    expect(await publishManyAction(idle, form({ type: "navigation_items", ids: JSON.stringify([row.id]) }))).toMatchObject({ status: "success" });
    expect((await readNavigation(db)).footer.at(-1)).toMatchObject({ label: "Publications", href: "/publications" });
    expect(refreshed).toContain("cms:navigation");
  });

  it("refuses unsafe links", async () => {
    const { createItemAction } = await import("@/lib/cms/editor-actions");
    const r = await createItemAction(idle, form({ type: "navigation_items", menu: "main", json: JSON.stringify({ label: "Evil", href: "javascript:alert(1)", external: false, enabled: true }) }));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/href/) });
  });

  it("reorders items as drafts, then publishes the new order", async () => {
    const { moveItemAction, publishManyAction } = await import("@/lib/cms/editor-actions");
    const footer = await db.select().from(t.navigationItems).where(eq(t.navigationItems.menu, "footer")).orderBy(t.navigationItems.position);
    const [a, b] = footer;
    expect(await moveItemAction(idle, form({ type: "navigation_items", id: a.id, otherId: b.id }))).toMatchObject({ status: "success" });
    expect((await readNavigation(db)).footer.slice(0, 2).map((i) => i.label)).toEqual([a.label, b.label]);
    expect((await readNavigation(db, { preview: true })).footer.slice(0, 2).map((i) => i.label)).toEqual([b.label, a.label]);
    await publishManyAction(idle, form({ type: "navigation_items", ids: JSON.stringify([a.id, b.id]) }));
    expect((await readNavigation(db)).footer.slice(0, 2).map((i) => i.label)).toEqual([b.label, a.label]);
  });

  it("deletes a menu item (and its dropdown items)", async () => {
    const { deleteItemAction } = await import("@/lib/cms/editor-actions");
    const [contact] = await db.select().from(t.navigationItems).where(and(eq(t.navigationItems.menu, "main"), eq(t.navigationItems.href, "/contact")));
    const children = await db.select().from(t.navigationItems).where(eq(t.navigationItems.parentId, contact.id));
    expect(children.length).toBeGreaterThan(0);
    expect(await deleteItemAction(idle, form({ type: "navigation_items", id: contact.id }))).toMatchObject({ status: "success" });
    expect(await db.select().from(t.navigationItems).where(eq(t.navigationItems.parentId, contact.id))).toHaveLength(0);
    expect((await readNavigation(db)).main.map((i) => i.href)).not.toContain("/contact");
  });
});

describe("home slides", () => {
  it("adds a slide as an unpublished copy", async () => {
    const { createItemAction } = await import("@/lib/cms/editor-actions");
    const { snapshot } = await getWorkingCopy(db, "homepage_slides", (await db.select().from(t.homepageSlides))[0].id);
    expect(await createItemAction(idle, form({ type: "homepage_slides", json: JSON.stringify({ ...snapshot, kicker: "New slide" }) }))).toMatchObject({ status: "success" });
    expect((await readHome(db)).slides).toHaveLength(2);
    expect((await readHome(db, { preview: true })).slides.map((s) => s.kicker)).toContain("New slide");
  });

  it("never deletes the last published slide", async () => {
    const { deleteItemAction } = await import("@/lib/cms/editor-actions");
    const published = await db.select().from(t.homepageSlides).where(eq(t.homepageSlides.status, "published"));
    expect(await deleteItemAction(idle, form({ type: "homepage_slides", id: published[0].id }))).toMatchObject({ status: "success" });
    expect(await deleteItemAction(idle, form({ type: "homepage_slides", id: published[1].id }))).toMatchObject({ status: "error", message: expect.stringMatching(/at least one/) });
    expect((await readHome(db)).slides).toHaveLength(1);
  });
});

describe("SEO", () => {
  it("validates, turns empty fields into “none”, applies directly and refreshes the SEO tag", async () => {
    const { saveSeoAction } = await import("@/lib/cms/editor-actions");
    const [about] = await db.select().from(t.pages).where(eq(t.pages.key, "about"));
    const base = { title: "About Vineyard", description: "", canonicalUrl: "", ogTitle: "", ogDescription: "", ogImageId: null, robotsIndex: true, robotsFollow: true };
    expect(await saveSeoAction(idle, form({ kind: "page", entityId: about.id, json: JSON.stringify({ ...base, canonicalUrl: "http://insecure.example" }) }))).toMatchObject({ status: "error" });
    expect(await saveSeoAction(idle, form({ kind: "page", entityId: about.id, json: JSON.stringify({ ...base, title: " " }) }))).toMatchObject({ status: "error" });
    expect(await saveSeoAction(idle, form({ kind: "page", entityId: about.id, json: JSON.stringify(base) }))).toMatchObject({ status: "success" });
    expect(await readSeo(db, "page", "about")).toMatchObject({ title: "About Vineyard", description: null, canonical: null });
    expect(refreshed).toContain("cms:seo");
    const [seoRow] = await db.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, "page"), eq(t.seoMetadata.entityId, about.id)));
    const versions = await db.select().from(t.contentRevisions).where(and(eq(t.contentRevisions.entityType, "seo_metadata"), eq(t.contentRevisions.entityId, seoRow.id))).orderBy(t.contentRevisions.version);
    expect(versions.map((v) => [v.version, v.state])).toEqual([
      [1, "superseded"],
      [2, "published"],
    ]); // continues the imported history
  });

  it("can stop a page from being indexed", async () => {
    const { saveSeoAction } = await import("@/lib/cms/editor-actions");
    const [contact] = await db.select().from(t.pages).where(eq(t.pages.key, "contact"));
    await saveSeoAction(idle, form({ kind: "page", entityId: contact.id, json: JSON.stringify({ title: "Contact", description: null, canonicalUrl: null, ogTitle: null, ogDescription: null, ogImageId: null, robotsIndex: false, robotsFollow: true }) }));
    expect((await readSeo(db, "page", "contact"))?.robotsIndex).toBe(false);
  });
});
