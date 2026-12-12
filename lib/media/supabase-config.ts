/**
 * Supabase Storage settings that are NOT secret: the project URL and the bucket name. Used by next.config.ts (which
 * images may be optimised and shown) and by the server-side adapter (lib/media/supabase.ts). The service-role key is
 * read only in that adapter, never here.
 */

/** Bucket names as Supabase allows them: lower case, digits, dots, hyphens, underscores; 3–63 characters. */
const BUCKET = /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/;

export type SupabasePublicConfig = { origin: string; hostname: string; port: string; bucket: string; publicPrefix: string };

/**
 * The validated public settings, or null when they are missing or invalid. `publicPrefix` is the path every uploaded
 * image's public URL starts with: /storage/v1/object/public/<bucket>/uploads/.
 */
export function supabasePublicConfig(env: Record<string, string | undefined> = process.env): SupabasePublicConfig | null {
  const raw = env.SUPABASE_URL?.trim();
  const bucket = env.SUPABASE_STORAGE_BUCKET?.trim();
  if (!raw || !bucket || !BUCKET.test(bucket)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  // HTTPS only, and a bare project origin (no path, credentials, query or fragment).
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
  return { origin: url.origin, hostname: url.hostname, port: url.port, bucket, publicPrefix: `/storage/v1/object/public/${bucket}/uploads/` };
}
