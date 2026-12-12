import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { MediaError } from "./process";

/**
 * Where uploaded files are kept (MEDIA_STORAGE):
 * - "local" (development, the default when unset): files under .media/ in the project (gitignored), served by
 *   app/media/[...path].
 * - "supabase" (production): a public Supabase Storage bucket (lib/media/supabase.ts), written only by this server
 *   with the service-role key (never shown in the CMS or sent to the browser).
 * Any other value (including the retired "blob") is a configuration error: uploads are refused rather than
 * silently stored somewhere else.
 * The 29 original images stay in public/ ("static"); they are never copied or uploaded anywhere.
 */
export type StorageKind = "local" | "supabase";

/** The configured storage, or "unsupported" for a value this version does not handle. */
export function storageKind(): StorageKind | "unsupported" {
  const v = process.env.MEDIA_STORAGE?.trim();
  if (!v || v === "local") return "local";
  if (v === "supabase") return "supabase";
  return "unsupported";
}

/** The configured storage for a new upload; refuses (with a controlled message) when it is not usable. */
export function requireStorageKind(): StorageKind {
  const kind = storageKind();
  if (kind !== "unsupported") return kind;
  console.error(`[media] MEDIA_STORAGE has an unsupported value; use "supabase" (production) or "local" (development)`);
  throw new MediaError("Uploads are not configured on this server (image storage is not set up). Ask the site's technical contact.");
}

/** .media/ in the project (MEDIA_LOCAL_DIR overrides it, for tests). */
export function localMediaDir() {
  return process.env.MEDIA_LOCAL_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), ".media");
}

/** Only keys this code creates: uploads/yyyy/mm/name.ext (lower-case letters, digits, hyphens, dots). */
const KEY = /^uploads\/\d{4}\/\d{2}\/[a-z0-9][a-z0-9-]*\.(jpg|png|webp|avif)$/;
export const isStorageKey = (key: string) => KEY.test(key);

function checkedKey(key: string) {
  if (!isStorageKey(key)) throw new MediaError("Invalid file key.");
  return key;
}

function localPath(key: string) {
  const dir = path.resolve(localMediaDir());
  const full = path.join(dir, checkedKey(key));
  if (!full.startsWith(dir + path.sep)) throw new MediaError("Invalid file key.");
  return full;
}

/** Stores a file; returns its public URL. */
export async function putFile(kind: StorageKind, key: string, bytes: Buffer, contentType: string): Promise<string> {
  if (kind === "local") {
    if (process.env.VERCEL) throw new MediaError("This server cannot store files locally. Media storage must be set to Supabase Storage.");
    const full = localPath(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, bytes, { flag: "wx" });
    return `/media/${key}`;
  }
  const { supabaseUpload } = await import("./supabase");
  return supabaseUpload(checkedKey(key), bytes, contentType);
}

/**
 * Removes a stored file (missing files are ignored). Never touches the original images in public/. `blob` is the
 * retired Vercel Blob storage: no such records exist, and their files cannot be removed by this version.
 */
export async function removeFile(kind: "static" | "local" | "supabase" | "blob", key: string, _url: string) {
  void _url;
  if (kind === "static") return;
  if (kind === "local") {
    await unlink(localPath(key)).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e;
    });
    return;
  }
  if (kind === "supabase") {
    const { supabaseRemove } = await import("./supabase");
    await supabaseRemove(checkedKey(key));
    return;
  }
  throw new MediaError("This file is in the retired Vercel Blob storage and cannot be removed by this version.");
}

/** Reads a local file (for the development media route). */
export async function readLocalFile(key: string) {
  return readFile(localPath(key));
}
