import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { MediaError } from "./process";

/**
 * Where uploaded files are kept (MEDIA_STORAGE):
 * - "local" (development): files under .media/ in the project (gitignored), served by app/media/[...path].
 * - "blob" (production): Vercel Blob, public read, using BLOB_READ_WRITE_TOKEN (never shown in the CMS).
 * The 29 original images stay in public/ ("static"); they are never copied or uploaded anywhere.
 */
export type StorageKind = "local" | "blob";

export function storageKind(): StorageKind {
  return process.env.MEDIA_STORAGE === "blob" ? "blob" : "local";
}

/** .media/ in the project (MEDIA_LOCAL_DIR overrides it, for tests). */
export function localMediaDir() {
  return process.env.MEDIA_LOCAL_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), ".media");
}

/** Only keys this code creates: uploads/yyyy/mm/name.ext (lower-case letters, digits, hyphens, dots). */
const KEY = /^uploads\/\d{4}\/\d{2}\/[a-z0-9][a-z0-9-]*\.(jpg|png|webp|avif)$/;
export const isStorageKey = (key: string) => KEY.test(key);

function localPath(key: string) {
  if (!isStorageKey(key)) throw new MediaError("Invalid file key.");
  const dir = path.resolve(localMediaDir());
  const full = path.join(dir, key);
  if (!full.startsWith(dir + path.sep)) throw new MediaError("Invalid file key.");
  return full;
}

function blobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new MediaError("Uploads are not configured on this server (no Blob storage connected). Ask the site's technical contact.");
  return token;
}

/** Stores a file; returns its public URL. */
export async function putFile(kind: StorageKind, key: string, bytes: Buffer, contentType: string): Promise<string> {
  if (kind === "local") {
    if (process.env.VERCEL) throw new MediaError("This server cannot store files locally. Media storage must be set to Vercel Blob.");
    const full = localPath(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, bytes, { flag: "wx" });
    return `/media/${key}`;
  }
  const { put } = await import("@vercel/blob");
  const blob = await put(key, bytes, { access: "public", contentType, addRandomSuffix: false, allowOverwrite: false, token: blobToken(), cacheControlMaxAge: 31_536_000 });
  return blob.url;
}

/** Removes a stored file (missing files are ignored). Never touches the original images in public/. */
export async function removeFile(kind: "static" | StorageKind, key: string, url: string) {
  if (kind === "static") return;
  if (kind === "local") {
    await unlink(localPath(key)).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e;
    });
    return;
  }
  const { del } = await import("@vercel/blob");
  await del(url, { token: blobToken() });
}

/** Reads a local file (for the development media route). */
export async function readLocalFile(key: string) {
  return readFile(localPath(key));
}
