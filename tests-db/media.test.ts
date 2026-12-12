import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdmin, createSession, type AdminIdentity } from "@/lib/auth/service";
import { importContent } from "@/lib/cms/migration/import";
import { getWorkingCopy, publish, saveDraft } from "@/lib/cms/publishing";
import { readAbout, readArticles } from "@/lib/cms/read";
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
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.42" }),
  draftMode: async () => ({ isEnabled: false, enable: () => {}, disable: () => {} }),
}));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), connection: async () => {} }));
const blobCalls: { op: string; args: unknown[] }[] = [];
vi.mock("@vercel/blob", () => ({
  put: async (...args: unknown[]) => (blobCalls.push({ op: "put", args }), { url: `https://abc.public.blob.vercel-storage.com/${String(args[0])}` }),
  del: async (...args: unknown[]) => void blobCalls.push({ op: "del", args }),
}));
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

let mediaDir: string;
beforeAll(async () => {
  mediaDir = await mkdtemp(path.join(tmpdir(), "vtc-media-"));
  process.env.MEDIA_LOCAL_DIR = mediaDir;
  process.env.MEDIA_STORAGE = "local";
  process.env.DATABASE_URL = testDatabaseUrl();
  ({ db, sql } = await resetTestDatabase());
  expect((await importContent(db)).errors).toEqual([]);
  admin = await createAdmin(db, { email: "admin@example.com", name: "Admin", password: "river stones sing at dawn" }, null, { log2N: 12, r: 8, p: 1 });
});
afterAll(async () => {
  await rm(mediaDir, { recursive: true, force: true });
  await sql?.end();
});
beforeEach(async () => {
  const { SESSION_COOKIE } = await import("@/lib/auth/cookie");
  jar.clear();
  jar.set(SESSION_COOKIE, (await createSession(db, admin.id, {})).token);
  refreshed.length = 0;
});

const actions = () => import("@/lib/media/actions");
const fileForm = (fields: Record<string, string>, bytes: Buffer, name = "photo.jpg", type = "image/jpeg") => {
  const f = form(fields);
  f.set("file", new File([new Uint8Array(bytes)], name, { type }));
  return f;
};
const photo = (w = 640, h = 480, colour = { r: 30, g: 120, b: 200 }) => sharp({ create: { width: w, height: h, channels: 3, background: colour } });
const filesIn = async (dir: string): Promise<string[]> => (await readdir(dir, { recursive: true, withFileTypes: true })).filter((d) => d.isFile()).map((d) => path.join(d.parentPath, d.name));

describe("uploading", () => {
  it("stores a clean copy: real type and size, camera and location data removed", async () => {
    const withGps = await photo()
      .jpeg()
      .withExif({ IFD0: { Make: "PhoneCo", Model: "X1" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "1/1 17/1 0/1" } })
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const r = await (await actions()).uploadMediaAction(idle, fileForm({ alt: "A blue square", folder: "Test Uploads" }, withGps, "My Photo (1).JPG"));
    expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/Folder/) });
    const ok = await (await actions()).uploadMediaAction(idle, fileForm({ alt: "A blue square", folder: "test-uploads" }, withGps, "My Photo (1).JPG"));
    expect(ok).toMatchObject({ status: "success", media: { width: 640, height: 480, folder: "test-uploads" } });
    const [row] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, ok.media!.id));
    expect(row).toMatchObject({ storage: "local", mimeType: "image/jpeg", alt: "A blue square", uploadedBy: admin.id });
    expect(row.storageKey).toMatch(/^uploads\/\d{4}\/\d{2}\/my-photo-1-[0-9a-f]{10}\.jpg$/);
    expect(row.url).toBe(`/media/${row.storageKey}`);
    const stored = await readFile(path.join(mediaDir, row.storageKey));
    expect(stored.length).toBe(row.byteSize);
    const meta = await sharp(stored).metadata();
    expect(meta.exif).toBeUndefined();
    expect(stored.includes(Buffer.from("PhoneCo"))).toBe(false);
    const [log] = await db.select().from(t.activityLogs).where(eq(t.activityLogs.entityId, row.id));
    expect(log.action).toBe("media.upload");
  });

  it("refuses SVG, non-images disguised as images, oversized files, huge dimensions and duplicates", async () => {
    const { uploadMediaAction } = await actions();
    const before = (await filesIn(mediaDir)).length;
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, svg, "logo.svg", "image/svg+xml"))).toMatchObject({ status: "error", message: expect.stringMatching(/SVG/) });
    expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, svg, "innocent.png", "image/png"))).toMatchObject({ status: "error", message: expect.stringMatching(/SVG/) });
    expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, Buffer.from("<?php system($_GET['c']); ?>"), "shell.jpg"))).toMatchObject({ status: "error", message: expect.stringMatching(/not an image/) });
    const gif = await photo(10, 10).gif().toBuffer();
    expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, gif, "a.gif", "image/gif"))).toMatchObject({ status: "error", message: expect.stringMatching(/GIF files are not accepted/) });
    expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, Buffer.alloc(4 * 1024 * 1024 + 1, 1), "big.jpg"))).toMatchObject({ status: "error", message: expect.stringMatching(/too large/) });
    const wide = await photo(12_000, 10).png().toBuffer();
    expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, wide, "wide.png", "image/png"))).toMatchObject({ status: "error", message: expect.stringMatching(/pixels/) });
    const png = await photo(50, 50, { r: 1, g: 2, b: 3 }).png().toBuffer();
    expect(await uploadMediaAction(idle, fileForm({ alt: "" }, png, "a.png", "image/png"))).toMatchObject({ status: "error", message: expect.stringMatching(/alternative text/) });
    expect(await uploadMediaAction(idle, fileForm({ alt: "dots" }, png, "a.png", "image/png"))).toMatchObject({ status: "success" });
    expect(await uploadMediaAction(idle, fileForm({ alt: "dots again" }, png, "b.png", "image/png"))).toMatchObject({ status: "error", message: expect.stringMatching(/already in the library/) });
    // Only the one accepted file was written.
    expect((await filesIn(mediaDir)).length).toBe(before + 1);
  });
});

describe("where an image is used", () => {
  it("lists live use, drafts and article texts; deleting is refused while in use", async () => {
    const { uploadMediaAction, deleteMediaAction } = await actions();
    const { findMediaReferences } = await import("@/lib/media/references");
    const up = await uploadMediaAction(idle, fileForm({ alt: "Portrait" }, await photo(300, 300, { r: 200, g: 10, b: 10 }).jpeg().toBuffer(), "portrait.jpg"));
    const media = up.media!;
    expect(await findMediaReferences(db, media)).toEqual([]);

    // In a draft only.
    const [member] = await db.select().from(t.teamMembers).orderBy(t.teamMembers.position).limit(1);
    const { snapshot } = await getWorkingCopy(db, "team_members", member.id);
    await saveDraft(db, admin, "team_members", member.id, { ...snapshot, photoId: media.id });
    expect((await findMediaReferences(db, media)).map((r) => r.where)).toEqual([expect.stringMatching(/unpublished draft/)]);
    expect(await deleteMediaAction(idle, form({ id: media.id }))).toMatchObject({ status: "error", message: expect.stringMatching(/in use/) });

    // Published: shown on the About page.
    await publish(db, admin, "team_members", member.id);
    expect((await findMediaReferences(db, media)).map((r) => r.where)).toEqual([`Team member ${member.name}`]);
    expect((await readAbout(db)).team!.members[0].image).toMatchObject({ src: media.url, alt: "Portrait", width: 300, height: 300 });

    // Inside an article's text (by address).
    const [article] = await db.select().from(t.articles).limit(1);
    const a = await getWorkingCopy(db, "articles", article.id);
    const body = { type: "doc", content: [...(a.snapshot.body as { content: unknown[] }).content, { type: "image", attrs: { src: media.url, alt: "Portrait" } }] };
    await saveDraft(db, admin, "articles", article.id, { ...a.snapshot, body });
    await publish(db, admin, "articles", article.id);
    expect((await findMediaReferences(db, media)).map((r) => r.where)).toEqual(expect.arrayContaining([`Team member ${member.name}`, `Article “${article.title}”`]));
    expect(await deleteMediaAction(idle, form({ id: media.id }))).toMatchObject({ status: "error" });
  });

  it("never deletes an original site image, and deletes an unused upload with its file", async () => {
    const { uploadMediaAction, deleteMediaAction } = await actions();
    const [original] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.storage, "static")).limit(1);
    expect(await deleteMediaAction(idle, form({ id: original.id }))).toMatchObject({ status: "error", message: expect.stringMatching(/original site images/) });
    const up = await uploadMediaAction(idle, fileForm({ alt: "Spare" }, await photo(20, 20, { r: 9, g: 9, b: 9 }).webp().toBuffer(), "spare.webp", "image/webp"));
    const [row] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, up.media!.id));
    expect(row.mimeType).toBe("image/webp");
    expect(await deleteMediaAction(idle, form({ id: row.id }))).toMatchObject({ status: "success" });
    expect(await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, row.id))).toHaveLength(0);
    await expect(readFile(path.join(mediaDir, row.storageKey))).rejects.toThrow();
    expect(refreshed).toContain("cms:media");
  });
});

describe("replacing and describing", () => {
  it("replaces the file everywhere (records, article texts, drafts) and keeps the old file only if a version needs it", async () => {
    const { replaceMediaAction } = await actions();
    const [used] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.filename, (await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.alt, "Portrait")))[0].filename));
    const next = await photo(400, 300, { r: 10, g: 200, b: 10 }).png().toBuffer();
    const r = await replaceMediaAction(idle, fileForm({ id: used.id }, next, "new portrait.png", "image/png"));
    expect(r).toMatchObject({ status: "success" });
    const [after] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, used.id));
    expect(after).toMatchObject({ mimeType: "image/png", width: 400, height: 300 });
    expect(after.url).not.toBe(used.url);
    // The About page and the article text follow.
    expect((await readAbout(db)).team!.members[0].image.src).toBe(after.url);
    const articles = await readArticles(db);
    expect(JSON.stringify(articles)).toContain(after.url);
    expect(JSON.stringify(articles)).not.toContain(used.url);
    // A published version of the article still names the old address, so the old file is kept for restores.
    await expect(readFile(path.join(mediaDir, used.storageKey))).resolves.toBeDefined();
    expect(await replaceMediaAction(idle, fileForm({ id: used.id }, next, "again.png", "image/png"))).toMatchObject({ status: "error", message: expect.stringMatching(/same image/) });
  });

  it("replacing an original image leaves its file in place", async () => {
    const { replaceMediaAction } = await actions();
    const [original] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.legacyKey, "heroSlide2"));
    const r = await replaceMediaAction(idle, fileForm({ id: original.id }, await photo(1600, 900, { r: 5, g: 50, b: 150 }).jpeg().toBuffer(), "hero.jpg"));
    expect(r).toMatchObject({ status: "success" });
    const [after] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, original.id));
    expect(after.storage).toBe("local");
    await expect(readFile(path.join(process.cwd(), "public", original.storageKey))).resolves.toBeDefined();
  });

  it("updates the description used on the site", async () => {
    const { updateMediaAction } = await actions();
    const [member] = await db.select().from(t.teamMembers).orderBy(t.teamMembers.position).limit(1);
    expect(await updateMediaAction(idle, form({ id: member.photoId!, alt: "Updated portrait description", folder: "team" }))).toMatchObject({ status: "success" });
    expect((await readAbout(db)).team!.members[0].image.alt).toBe("Updated portrait description");
    expect(await updateMediaAction(idle, form({ id: member.photoId!, alt: "  ", folder: "team" }))).toMatchObject({ status: "error" });
  });
});

describe("Vercel Blob storage", () => {
  it("uploads publicly with the server token, and refuses when no token is configured", async () => {
    const { uploadMediaAction } = await actions();
    process.env.MEDIA_STORAGE = "blob";
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    try {
      delete process.env.BLOB_READ_WRITE_TOKEN;
      const img = await photo(32, 32, { r: 77, g: 0, b: 77 }).jpeg().toBuffer();
      expect(await uploadMediaAction(idle, fileForm({ alt: "Blob" }, img, "b.jpg"))).toMatchObject({ status: "error", message: expect.stringMatching(/not configured/) });
      process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test_token";
      const r = await uploadMediaAction(idle, fileForm({ alt: "Blob" }, img, "b.jpg"));
      expect(r).toMatchObject({ status: "success" });
      const put = blobCalls.find((c) => c.op === "put")!;
      expect(put.args[0]).toMatch(/^uploads\/\d{4}\/\d{2}\/b-[0-9a-f]{10}\.jpg$/);
      expect(put.args[2]).toMatchObject({ access: "public", contentType: "image/jpeg", token: "vercel_blob_rw_test_token", allowOverwrite: false });
      const [row] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, r.media!.id));
      expect(row).toMatchObject({ storage: "blob", url: expect.stringMatching(/^https:\/\/abc\.public\.blob\.vercel-storage\.com\/uploads\//) });
      // The token never reaches the browser or the database.
      expect(JSON.stringify(r)).not.toContain("vercel_blob_rw_test_token");
      expect(JSON.stringify(row)).not.toContain("vercel_blob_rw_test_token");
      expect(await (await actions()).deleteMediaAction(idle, form({ id: row.id }))).toMatchObject({ status: "success" });
      expect(blobCalls.find((c) => c.op === "del")?.args[0]).toBe(row.url);
    } finally {
      process.env.MEDIA_STORAGE = "local";
      if (token === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
      else process.env.BLOB_READ_WRITE_TOKEN = token;
    }
  });
});

describe("access", () => {
  it("refuses every media action without a session", async () => {
    jar.clear();
    const { uploadMediaAction, updateMediaAction, replaceMediaAction, deleteMediaAction } = await actions();
    const img = await photo(8, 8).jpeg().toBuffer();
    for (const r of [
      await uploadMediaAction(idle, fileForm({ alt: "x" }, img)),
      await updateMediaAction(idle, form({ id: "00000000-0000-4000-8000-000000000000", alt: "x" })),
      await replaceMediaAction(idle, fileForm({ id: "00000000-0000-4000-8000-000000000000" }, img)),
      await deleteMediaAction(idle, form({ id: "00000000-0000-4000-8000-000000000000" })),
    ])
      expect(r).toMatchObject({ status: "error", message: expect.stringMatching(/session/) });
  });
});
