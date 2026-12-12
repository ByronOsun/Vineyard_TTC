import { isStorageKey, readLocalFile, storageKind } from "@/lib/media/storage";

/**
 * Serves images uploaded with local storage (development: files under .media/). Only keys the CMS creates are
 * served (uploads/yyyy/mm/name.ext, image extensions only); with Supabase Storage (or any other setting) this route always answers 404.
 * The files were re-encoded by Sharp on upload, so they are plain images; they are still sent with nosniff and a
 * sandboxing CSP.
 */
const types: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" };

export async function GET(_request: Request, ctx: RouteContext<"/media/[...path]">) {
  const { path } = await ctx.params;
  const key = path.join("/");
  if (storageKind() !== "local" || !isStorageKey(key)) return new Response("Not found", { status: 404 });
  try {
    const bytes = await readLocalFile(key);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": types[key.split(".").pop()!],
        "Content-Length": String(bytes.length),
        // Keys are unique and never reused, so the file at an address never changes.
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
