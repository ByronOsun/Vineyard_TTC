import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "vtc-route-"));
  process.env.MEDIA_LOCAL_DIR = dir;
  process.env.MEDIA_STORAGE = "local";
  await mkdir(path.join(dir, "uploads/2026/12"), { recursive: true });
  await writeFile(path.join(dir, "uploads/2026/12/photo-abc.jpg"), Buffer.from([0xff, 0xd8, 0xff]));
  await writeFile(path.join(dir, "secret.txt"), "secret");
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const get = async (...segments: string[]) => {
  const { GET } = await import("@/app/media/[...path]/route");
  return GET(new Request("http://localhost/media"), { params: Promise.resolve({ path: segments }) } as never);
};

describe("local media route", () => {
  it("serves an uploaded image with safe headers", async () => {
    const r = await get("uploads", "2026", "12", "photo-abc.jpg");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("refuses anything else: other files, traversal, other types, missing files, and when storage is not local", async () => {
    for (const segments of [["secret.txt"], ["uploads", "..", "secret.txt"], ["uploads", "2026", "12", "..", "..", "..", "secret.txt"], ["..", "..", "etc", "passwd"], ["uploads", "2026", "12", "photo-abc.svg"], ["uploads", "2026", "12", "PHOTO.jpg"], ["uploads", "2026", "12", "missing.jpg"]])
      expect((await get(...segments)).status, segments.join("/")).toBe(404);
    for (const mode of ["supabase", "blob"]) {
      process.env.MEDIA_STORAGE = mode;
      expect((await get("uploads", "2026", "12", "photo-abc.jpg")).status, mode).toBe(404);
    }
    process.env.MEDIA_STORAGE = "local";
  });
});
