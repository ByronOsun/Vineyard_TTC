import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAdmin, createSession, type AdminIdentity } from "@/lib/auth/service";
import { importContent } from "@/lib/cms/migration/import";
import { discardDraft, getWorkingCopy, listRevisions, listUnpublished, publish, PublishingError, restoreVersion, saveDraft, unpublish } from "@/lib/cms/publishing";
import { readAbout, readHome, readInsights, readSettings } from "@/lib/cms/read";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { resetTestDatabase, testDatabaseUrl } from "./helpers";

// Server Actions: fake request cookies, and capture the cache tags they refresh.
const jar = new Map<string, string>();
const refreshed: string[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.30" }),
  draftMode: async () => ({ isEnabled: false, enable: () => {}, disable: () => {} }),
}));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), connection: async () => {} }));
vi.mock("next/cache", async (importOriginal) => ({ ...(await importOriginal<object>()), updateTag: (tag: string) => void refreshed.push(tag) }));

let db: Database;
let sql: Awaited<ReturnType<typeof resetTestDatabase>>["sql"];
let admin: AdminIdentity;
const preview = { preview: true };

beforeAll(async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  ({ db, sql } = await resetTestDatabase());
  expect((await importContent(db)).errors).toEqual([]);
  admin = await createAdmin(db, { email: "editor@example.com", name: "Editor", password: "river stones sing at dawn" }, null, { log2N: 12, r: 8, p: 1 });
});
afterAll(async () => {
  await sql?.end();
});

const firstCounter = async () => (await db.select().from(t.counters).where(eq(t.counters.position, 0)))[0];

describe("drafts", () => {
  it("saving a draft leaves the live site unchanged; preview shows it", async () => {
    const c = await firstCounter();
    const { snapshot } = await getWorkingCopy(db, "counters", c.id);
    await saveDraft(db, admin, "counters", c.id, { ...snapshot, value: 31 });
    expect((await readAbout(db)).counters?.items[0].value).toBe(30);
    expect((await readAbout(db, preview)).counters?.items[0].value).toBe(31);
    const copy = await getWorkingCopy(db, "counters", c.id);
    expect([copy.hasDraft, copy.snapshot.value]).toEqual([true, 31]);
  });

  it("saving again replaces the same draft (one draft per item)", async () => {
    const c = await firstCounter();
    const { snapshot } = await getWorkingCopy(db, "counters", c.id);
    await saveDraft(db, admin, "counters", c.id, { ...snapshot, value: 32 });
    const drafts = (await listRevisions(db, "counters", c.id)).filter((r) => r.state === "draft");
    expect(drafts).toHaveLength(1);
    expect((await readAbout(db, preview)).counters?.items[0].value).toBe(32);
  });

  it("refuses invalid content and keeps the previous draft", async () => {
    const c = await firstCounter();
    const { snapshot } = await getWorkingCopy(db, "counters", c.id);
    await expect(saveDraft(db, admin, "counters", c.id, { ...snapshot, label: "  " })).rejects.toThrow(PublishingError);
    await expect(saveDraft(db, admin, "counters", c.id, { ...snapshot, value: -5 })).rejects.toThrow(/Not saved/);
    expect((await getWorkingCopy(db, "counters", c.id)).snapshot.value).toBe(32);
  });

  it("lists items with unpublished changes", async () => {
    const items = await listUnpublished(db);
    expect(items.some((i) => i.type === "counters" && i.hasDraft && i.previewPath === "/about")).toBe(true);
  });
});

describe("publishing and versions", () => {
  it("publishing puts the draft live, records the version and returns the tags to refresh", async () => {
    const c = await firstCounter();
    const { tags } = await publish(db, admin, "counters", c.id);
    expect(tags).toContain("cms:counters");
    expect((await readAbout(db)).counters?.items[0].value).toBe(32);
    const revs = await listRevisions(db, "counters", c.id);
    expect(revs.map((r) => [r.version, r.state])).toEqual([
      [2, "published"],
      [1, "superseded"],
    ]);
    expect((await getWorkingCopy(db, "counters", c.id)).hasDraft).toBe(false);
  });

  it("restoring an old version makes it the draft; publishing puts it back live", async () => {
    const c = await firstCounter();
    await restoreVersion(db, admin, "counters", c.id, 1);
    expect((await readAbout(db)).counters?.items[0].value).toBe(32);
    expect((await readAbout(db, preview)).counters?.items[0].value).toBe(30);
    await publish(db, admin, "counters", c.id);
    expect((await readAbout(db)).counters?.items[0].value).toBe(30);
    const revs = await listRevisions(db, "counters", c.id);
    expect(revs[0]).toMatchObject({ version: 3, state: "published", note: "Restored from version 1" });
  });

  it("discarding a draft keeps the published version", async () => {
    const c = await firstCounter();
    const { snapshot } = await getWorkingCopy(db, "counters", c.id);
    await saveDraft(db, admin, "counters", c.id, { ...snapshot, label: "Years of Excellence" });
    await discardDraft(db, admin, "counters", c.id);
    expect((await readAbout(db, preview)).counters?.items[0].label).toBe("Years of Experience");
    expect((await getWorkingCopy(db, "counters", c.id)).hasDraft).toBe(false);
    expect((await listRevisions(db, "counters", c.id)).some((r) => r.state === "draft")).toBe(false);
  });

  it("publishing moves image usage to the newly used image", async () => {
    const [slide] = await db.select().from(t.homepageSlides).where(eq(t.homepageSlides.position, 0));
    const [other] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.legacyKey, "servicesHero"));
    const { snapshot } = await getWorkingCopy(db, "homepage_slides", slide.id);
    await saveDraft(db, admin, "homepage_slides", slide.id, { ...snapshot, imageId: other.id });
    await publish(db, admin, "homepage_slides", slide.id);
    const usage = await db.select().from(t.mediaUsages).where(and(eq(t.mediaUsages.entityType, "homepage_slides"), eq(t.mediaUsages.entityId, slide.id)));
    expect(usage.map((u) => u.mediaId)).toEqual([other.id]);
    expect((await readHome(db)).slides[0].image.src).toBe(other.url);
    await restoreVersion(db, admin, "homepage_slides", slide.id, 1);
    await publish(db, admin, "homepage_slides", slide.id);
  });

  it("team member links change through drafts too", async () => {
    const [m] = await db.select().from(t.teamMembers).where(eq(t.teamMembers.position, 2));
    const { snapshot } = await getWorkingCopy(db, "team_members", m.id);
    expect(snapshot.links).toEqual([]);
    await saveDraft(db, admin, "team_members", m.id, { ...snapshot, links: [{ network: "linkedin", url: "https://www.linkedin.com/in/example", enabled: true }] });
    expect((await readAbout(db)).team?.members[2].social).toEqual({});
    expect((await readAbout(db, preview)).team?.members[2].social).toEqual({ linkedin: "https://www.linkedin.com/in/example" });
    await publish(db, admin, "team_members", m.id);
    expect(await db.select().from(t.teamMemberLinks).where(eq(t.teamMemberLinks.memberId, m.id))).toHaveLength(1);
    await restoreVersion(db, admin, "team_members", m.id, 1);
    await publish(db, admin, "team_members", m.id);
    expect(await db.select().from(t.teamMemberLinks).where(eq(t.teamMemberLinks.memberId, m.id))).toHaveLength(0);
  });

  it("settings are drafted and published the same way", async () => {
    const { snapshot } = await getWorkingCopy(db, "site_settings", "contact");
    const value = { ...(snapshot.value as object), phoneDisplay: "+254 700 000 000" };
    await saveDraft(db, admin, "site_settings", "contact", { value });
    expect((await readSettings(db)).contact.phoneDisplay).toBe("+254 706 671 468");
    expect((await readSettings(db, preview)).contact.phoneDisplay).toBe("+254 700 000 000");
    await discardDraft(db, admin, "site_settings", "contact");
  });

  it("a hidden section disappears in preview only, until published", async () => {
    const [about] = await db.select().from(t.pages).where(eq(t.pages.key, "about"));
    const [clients] = await db.select().from(t.pageSections).where(and(eq(t.pageSections.pageId, about.id), eq(t.pageSections.key, "clients")));
    const { snapshot } = await getWorkingCopy(db, "page_sections", clients.id);
    await saveDraft(db, admin, "page_sections", clients.id, { ...snapshot, visible: false });
    expect((await readAbout(db)).clients).not.toBeNull();
    expect((await readAbout(db, preview)).clients).toBeNull();
    await discardDraft(db, admin, "page_sections", clients.id);
  });

  it("a section draft is validated against its own section type", async () => {
    const [about] = await db.select().from(t.pages).where(eq(t.pages.key, "about"));
    const [team] = await db.select().from(t.pageSections).where(and(eq(t.pageSections.pageId, about.id), eq(t.pageSections.key, "team")));
    const { snapshot } = await getWorkingCopy(db, "page_sections", team.id);
    await expect(saveDraft(db, admin, "page_sections", team.id, { ...snapshot, data: { heading: "" } })).rejects.toThrow(/Not saved/);
  });
});

describe("unpublish and archive", () => {
  it("unpublishing takes an article off the site; preview still shows it; archiving hides it from preview too", async () => {
    const [a] = await db.select().from(t.articles);
    await unpublish(db, admin, "articles", a.id);
    expect((await readInsights(db)).articles).toHaveLength(0);
    expect((await readInsights(db, preview)).articles).toHaveLength(1);
    await unpublish(db, admin, "articles", a.id, { archive: true });
    expect((await readInsights(db, preview)).articles).toHaveLength(0);
    await publish(db, admin, "articles", a.id);
    const [back] = await db.select().from(t.articles).where(eq(t.articles.id, a.id));
    expect(back.status).toBe("published");
    expect(back.publishedAt?.toISOString()).toBe(a.publishedAt?.toISOString()); // the original date is kept
  });

  it("pages cannot be unpublished (their addresses must keep working)", async () => {
    const [home] = await db.select().from(t.pages).where(eq(t.pages.key, "home"));
    await expect(unpublish(db, admin, "pages", home.id)).rejects.toThrow(/cannot be unpublished/);
  });

  it("every operation is in the activity log", async () => {
    const actions = (await db.select({ a: t.activityLogs.action }).from(t.activityLogs)).map((r) => r.a);
    for (const a of ["content.save_draft", "content.publish", "content.restore", "content.discard_draft", "content.unpublish", "content.archive"]) expect(actions, a).toContain(a);
  });
});

describe("publishing Server Actions", () => {
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };

  it("refuse requests without a valid session", async () => {
    jar.clear();
    const { publishAction } = await import("@/lib/cms/publish-actions");
    const c = await firstCounter();
    expect(await publishAction({ status: "idle" }, form({ type: "counters", id: c.id }))).toMatchObject({ status: "error", message: expect.stringMatching(/session/) });
  });

  it("refuse unknown content types", async () => {
    const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
    jar.set(SESSION_COOKIE, (await createSession(db, admin.id, {})).token);
    const { publishAction } = await import("@/lib/cms/publish-actions");
    expect(await publishAction({ status: "idle" }, form({ type: "admin_users", id: admin.id }))).toEqual({ status: "error", message: "Invalid request." });
  });

  it("publish and refresh exactly the affected cache tags", async () => {
    const { publishAction } = await import("@/lib/cms/publish-actions");
    const c = await firstCounter();
    const { snapshot } = await getWorkingCopy(db, "counters", c.id);
    await saveDraft(db, admin, "counters", c.id, { ...snapshot, value: 30 });
    refreshed.length = 0;
    const r = await publishAction({ status: "idle" }, form({ type: "counters", id: c.id }));
    expect(r.status).toBe("success");
    expect(refreshed.sort()).toEqual(["cms:counters", "cms:search"]);
  });
});
