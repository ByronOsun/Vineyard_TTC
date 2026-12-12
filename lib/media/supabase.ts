import "server-only";
import { StorageClient } from "@supabase/storage-js";
import { MediaError } from "./process";
import { supabasePublicConfig } from "./supabase-config";

/**
 * Supabase Storage adapter (MEDIA_STORAGE=supabase): uploads processed images to a PUBLIC bucket and removes them.
 *
 * - Server-only. The service-role key (SUPABASE_SERVICE_ROLE_KEY) is read here and nowhere else; it is never sent to
 *   the browser, never put in a NEXT_PUBLIC_ variable, and never included in an error message, log or return value.
 * - Visitors read images through the bucket's public URLs. Nobody can write to the bucket except this server (the
 *   service role); the CMS allows that only to signed-in administrators (lib/media/actions.ts).
 * - Keys are the ones lib/media/process.ts generates (uploads/yyyy/mm/name-random.ext), checked by the caller
 *   (lib/media/storage.ts) before any call, so no path from outside can reach the bucket.
 * - Objects are never overwritten (upsert: false) and are cached for a year (their addresses are never reused).
 */

const CACHE_SECONDS = "31536000";

/**
 * The two kinds of Supabase key with write access to Storage (https://supabase.com/docs/guides/api/api-keys):
 * - "legacy": the service_role JWT (three base64url parts, starting `eyJ`). Sent as `apikey` AND as
 *   `Authorization: Bearer`, as Supabase's own client does.
 * - "secret": the new secret key (`sb_secret_…`). Not a JWT: Supabase requires it on `apikey` only, never on
 *   `Authorization: Bearer` (anything that tries to verify it as a JWT fails).
 * Anything else (including a publishable `sb_publishable_…` key, which cannot write) is refused.
 */
const LEGACY_JWT = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const SECRET_KEY = /^sb_secret_[A-Za-z0-9_-]{16,}$/;

export function keyType(key: string): "legacy" | "secret" | null {
  if (LEGACY_JWT.test(key)) return "legacy";
  if (SECRET_KEY.test(key)) return "secret";
  return null;
}

/** The request headers for a key: `apikey` always; `Authorization` only for a legacy JWT. */
export function authHeaders(key: string): Record<string, string> {
  const type = keyType(key);
  if (type === "legacy") return { apikey: key, Authorization: `Bearer ${key}` };
  if (type === "secret") return { apikey: key };
  throw new MediaError("Uploads are not configured on this server (image storage is not set up). Ask the site's technical contact.");
}

/** The full server configuration, or a controlled error naming what is missing or wrong (never its value). */
function serverConfig() {
  const pub = supabasePublicConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const missing = [!process.env.SUPABASE_URL?.trim() && "SUPABASE_URL", !process.env.SUPABASE_STORAGE_BUCKET?.trim() && "SUPABASE_STORAGE_BUCKET", !key && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean);
  if (missing.length || !pub || !key) {
    console.error(`[media] Supabase Storage is not configured: ${missing.length ? `missing ${missing.join(", ")}` : "SUPABASE_URL must be an https:// project URL and SUPABASE_STORAGE_BUCKET a valid bucket name"}`);
    throw new MediaError("Uploads are not configured on this server (image storage is not set up). Ask the site's technical contact.");
  }
  if (!keyType(key)) {
    console.error("[media] Supabase Storage is not configured: SUPABASE_SERVICE_ROLE_KEY is not a service_role key (eyJ…) or a secret key (sb_secret_…)");
    throw new MediaError("Uploads are not configured on this server (image storage is not set up). Ask the site's technical contact.");
  }
  return { ...pub, key };
}

function bucketApi() {
  const c = serverConfig();
  const client = new StorageClient(`${c.origin}/storage/v1`, authHeaders(c.key));
  return { bucket: client.from(c.bucket), config: c };
}

/** A provider error, made safe to log: never the key, at most 200 characters. */
function describe(error: unknown): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const e = error as { name?: unknown; message?: unknown; statusCode?: unknown; status?: unknown } | null;
  const status = e?.statusCode ?? e?.status;
  let text = `${typeof e?.name === "string" ? e.name : "Error"}${status ? ` ${String(status)}` : ""}: ${typeof e?.message === "string" ? e.message : String(error)}`;
  if (key) text = text.split(key).join("[redacted]");
  return text.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 200);
}

/** Uploads a processed image; returns its public URL. */
export async function supabaseUpload(key: string, bytes: Buffer, contentType: string): Promise<string> {
  const { bucket, config } = bucketApi();
  let result: Awaited<ReturnType<typeof bucket.upload>>;
  try {
    result = await bucket.upload(key, bytes, { contentType, cacheControl: CACHE_SECONDS, upsert: false });
  } catch (e) {
    console.error(`[media] Supabase upload failed: ${describe(e)}`);
    throw new MediaError("The image could not be stored. Nothing was changed; please try again.");
  }
  if (result.error) {
    console.error(`[media] Supabase upload failed: ${describe(result.error)}`);
    throw new MediaError("The image could not be stored. Nothing was changed; please try again.");
  }
  const url = bucket.getPublicUrl(key).data.publicUrl;
  // The public address must be exactly where next.config.ts allows images from.
  if (!url.startsWith(`${config.origin}${config.publicPrefix}`)) {
    console.error("[media] Supabase returned an unexpected public URL; removing the upload");
    await bucket.remove([key]).catch(() => {});
    throw new MediaError("The image could not be stored. Nothing was changed; please try again.");
  }
  return url;
}

/** Removes a stored image. An object that is already gone counts as removed. */
export async function supabaseRemove(key: string): Promise<void> {
  const { bucket } = bucketApi();
  let result: Awaited<ReturnType<typeof bucket.remove>>;
  try {
    result = await bucket.remove([key]);
  } catch (e) {
    throw new MediaError(`Supabase delete failed: ${describe(e)}`);
  }
  if (result.error) throw new MediaError(`Supabase delete failed: ${describe(result.error)}`);
}
