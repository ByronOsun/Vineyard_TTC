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
// Supabase Storage is never called for real: a fake StorageClient records every call and can be told to fail.
const supa = vi.hoisted(() => ({
  calls: [] as { op: string; url?: string; headers?: Record<string, string>; bucket?: string; args: unknown[] }[],
  objects: new Set<string>(),
  failNext: null as null | "upload" | "remove",
}));
vi.mock("@supabase/storage-js", () => ({
  StorageClient: class {
    constructor(
      private url: string,
      private headers: Record<string, string>,
    ) {
      supa.calls.push({ op: "client", url, headers, args: [] });
    }
    from(bucket: string) {
      const url = this.url;
      return {
        upload: async (path: string, body: unknown, options: unknown) => {
          supa.calls.push({ op: "upload", bucket, args: [path, body, options] });
          if (supa.failNext === "upload") return (supa.failNext = null), { data: null, error: { name: "StorageApiError", statusCode: "403", message: "new row violates row-level security policy" } };
          supa.objects.add(`${bucket}/${path}`);
          return { data: { id: "1", path, fullPath: `${bucket}/${path}` }, error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `${url}/object/public/${bucket}/${path}` } }),
        remove: async (paths: string[]) => {
          supa.calls.push({ op: "remove", bucket, args: [paths] });
          if (supa.failNext === "remove") return (supa.failNext = null), { data: null, error: { name: "StorageApiError", statusCode: "500", message: "internal error" } };
          for (const p of paths) supa.objects.delete(`${bucket}/${p}`);
          return { data: [], error: null };
        },
      };
    }
  },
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

describe("Supabase Storage (production storage, mocked)", () => {
  // A fake legacy service_role JWT (never real): sent as apikey and Authorization.
  const KEY = "eyJmYWtlIjoibGVnYWN5In0.eyJyb2xlIjoidGVzdCJ9.not-a-real-signature_0123456789";
  const supabaseEnv = { MEDIA_STORAGE: "supabase", SUPABASE_URL: "https://abcdefghijklmnop.supabase.co", SUPABASE_STORAGE_BUCKET: "vineyard-media", SUPABASE_SERVICE_ROLE_KEY: KEY };
  const withEnv = async (env: Record<string, string | undefined>, fn: () => Promise<void>) => {
    const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
    else process.env[k] = v;
    try {
      await fn();
    } finally {
      for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  const img = (r: number) => photo(32, 32, { r, g: 5, b: 99 }).jpeg().toBuffer();

  it("refuses uploads when any setting is missing or MEDIA_STORAGE is not supported, storing nothing", async () => {
    const { uploadMediaAction } = await actions();
    const before = (await db.select().from(t.mediaAssets)).length;
    for (const missing of ["SUPABASE_URL", "SUPABASE_STORAGE_BUCKET", "SUPABASE_SERVICE_ROLE_KEY"])
      await withEnv({ ...supabaseEnv, [missing]: undefined }, async () => {
        expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, await img(10), "a.jpg"))).toMatchObject({ status: "error", message: expect.stringMatching(/not configured/) });
      });
    await withEnv({ ...supabaseEnv, SUPABASE_URL: "http://insecure.example" }, async () => {
      expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, await img(11), "a.jpg"))).toMatchObject({ status: "error", message: expect.stringMatching(/not configured/) });
    });
    await withEnv({ MEDIA_STORAGE: "blob" }, async () => {
      expect(await uploadMediaAction(idle, fileForm({ alt: "x" }, await img(12), "a.jpg"))).toMatchObject({ status: "error", message: expect.stringMatching(/not configured/) });
    });
    expect((await db.select().from(t.mediaAssets)).length).toBe(before);
    expect(supa.calls.filter((c) => c.op === "upload")).toHaveLength(0);
  });

  it("uploads the cleaned image to the public bucket with the server key, records it, and deletes it", async () => {
    await withEnv(supabaseEnv, async () => {
      const { uploadMediaAction, deleteMediaAction } = await actions();
      supa.calls.length = 0;
      const r = await uploadMediaAction(idle, fileForm({ alt: "Supabase image", folder: "team" }, await img(20), "Team Photo.JPG"));
      expect(r).toMatchObject({ status: "success" });
      const client = supa.calls.find((c) => c.op === "client")!;
      expect(client.url).toBe("https://abcdefghijklmnop.supabase.co/storage/v1");
      expect(client.headers).toEqual({ apikey: KEY, Authorization: `Bearer ${KEY}` });
      const up = supa.calls.find((c) => c.op === "upload")!;
      expect(up.bucket).toBe("vineyard-media");
      expect(up.args[0]).toMatch(/^uploads\/\d{4}\/\d{2}\/team-photo-[0-9a-f]{10}\.jpg$/);
      expect(up.args[2]).toEqual({ contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
      // What is stored is the Sharp-processed image (no EXIF), not the original bytes.
      expect((await sharp(up.args[1] as Buffer).metadata()).exif).toBeUndefined();
      const [row] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, r.media!.id));
      expect(row).toMatchObject({ storage: "supabase", storageKey: up.args[0], url: `https://abcdefghijklmnop.supabase.co/storage/v1/object/public/vineyard-media/${up.args[0] as string}`, mimeType: "image/jpeg", width: 32, height: 32 });
      // The key never reaches the browser or the database.
      expect(JSON.stringify(r)).not.toContain(KEY);
      expect(JSON.stringify(row)).not.toContain(KEY);
      expect(await deleteMediaAction(idle, form({ id: row.id }))).toMatchObject({ status: "success" });
      expect(supa.calls.find((c) => c.op === "remove")?.args[0]).toEqual([row.storageKey]);
      expect(supa.objects.has(`vineyard-media/${row.storageKey}`)).toBe(false);
    });
  });

  it("an upload refused by Supabase stores no record and does not leak the key", async () => {
    await withEnv(supabaseEnv, async () => {
      const { uploadMediaAction } = await actions();
      const before = (await db.select().from(t.mediaAssets)).length;
      const logged: string[] = [];
      const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
      supa.failNext = "upload";
      const r = await uploadMediaAction(idle, fileForm({ alt: "x" }, await img(30), "c.jpg"));
      spy.mockRestore();
      expect(r).toMatchObject({ status: "error", message: "The image could not be stored. Nothing was changed; please try again." });
      expect((await db.select().from(t.mediaAssets)).length).toBe(before);
      expect(logged.join("\n")).toMatch(/Supabase upload failed: StorageApiError 403/);
      expect(logged.join("\n")).not.toContain(KEY);
    });
  });

  it("replacing a Supabase image stores the new file and removes the old one", async () => {
    await withEnv(supabaseEnv, async () => {
      const { uploadMediaAction, replaceMediaAction, deleteMediaAction } = await actions();
      const r = await uploadMediaAction(idle, fileForm({ alt: "Old" }, await img(40), "old.jpg"));
      const [old] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, r.media!.id));
      supa.calls.length = 0;
      const next = await photo(48, 24, { r: 41, g: 5, b: 99 }).png().toBuffer();
      expect(await replaceMediaAction(idle, fileForm({ id: old.id }, next, "new.png", "image/png"))).toMatchObject({ status: "success" });
      const [after] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, old.id));
      expect(after).toMatchObject({ storage: "supabase", mimeType: "image/png", width: 48, height: 24 });
      expect(after.storageKey).not.toBe(old.storageKey);
      expect(supa.calls.find((c) => c.op === "remove")?.args[0]).toEqual([old.storageKey]);
      expect(supa.objects.has(`vineyard-media/${after.storageKey}`)).toBe(true);
      expect(await deleteMediaAction(idle, form({ id: old.id }))).toMatchObject({ status: "success" });
    });
  });

  it("a failed deletion in Supabase still removes the unused record, and is logged without the key", async () => {
    await withEnv(supabaseEnv, async () => {
      const { uploadMediaAction, deleteMediaAction } = await actions();
      const r = await uploadMediaAction(idle, fileForm({ alt: "Doomed" }, await img(50), "d.jpg"));
      const logged: string[] = [];
      const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
      supa.failNext = "remove";
      expect(await deleteMediaAction(idle, form({ id: r.media!.id }))).toMatchObject({ status: "success" });
      spy.mockRestore();
      expect(await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, r.media!.id))).toHaveLength(0);
      expect(logged.join("\n")).toMatch(/file not removed: Supabase delete failed: StorageApiError 500/);
      expect(logged.join("\n")).not.toContain(KEY);
    });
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
