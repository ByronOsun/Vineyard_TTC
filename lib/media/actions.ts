"use server";

import { updateTag } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { authorise } from "@/lib/auth/authorise";
import type { FormState } from "@/lib/auth/form-state";
import { logActivity } from "@/lib/cms/activity";
import { cmsTags } from "@/lib/cms/tags";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { MAX_UPLOAD_BYTES, MediaError, prepareImage, storageKeyFor } from "./process";
import { findMediaReferences } from "./references";
import { putFile, removeFile, requireStorageKind, type StorageKind } from "./storage";

z.config({ jitless: true });

/**
 * Media library actions. Each checks the session and permission on the server. Files are validated and cleaned by
 * Sharp before they are stored (lib/media/process.ts); nothing the browser says about a file is trusted.
 */

export type UploadState = FormState & { media?: { id: string; url: string; alt: string; width: number; height: number; folder: string; filename: string } };

const alt = z.string().trim().min(1, "Describe the image for people who cannot see it (alternative text).").max(300, "Keep the description under 300 characters.");
const folder = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Folder: lower-case letters, numbers and hyphens")
  .max(40)
  .or(z.literal("").transform(() => "uploads"));

const message = (e: unknown): FormState => {
  if (e instanceof MediaError) return { status: "error", message: e.message };
  if (e instanceof z.ZodError) return { status: "error", message: e.issues.map((i) => i.message).join(" ") };
  console.error("[media]", e instanceof Error ? e.message : e);
  return { status: "error", message: "Something went wrong. Nothing was changed." };
};

const refresh = (tags: string[]) => {
  for (const tag of new Set(tags)) updateTag(tag);
};

/** The uploaded file from a form, size-checked before it is read into memory. */
async function fileFrom(form: FormData): Promise<{ name: string; bytes: Buffer }> {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new MediaError("Choose an image file to upload.");
  if (file.size > MAX_UPLOAD_BYTES) throw new MediaError(`The file is too large (${(file.size / 1048576).toFixed(1)} MB). The limit is 4 MB.`);
  return { name: file.name || "image", bytes: Buffer.from(await file.arrayBuffer()) };
}

/** Uploads an image to the library. Returns the new image (so an editor can select it at once). */
export async function uploadMediaAction(_prev: UploadState, form: FormData): Promise<UploadState> {
  const auth = await authorise("media.upload");
  if (!auth.ok) return auth.state;
  let stored: { kind: StorageKind; key: string; url: string } | undefined;
  try {
    const input = { alt: alt.parse(form.get("alt") ?? ""), folder: folder.parse(form.get("folder") ?? "") };
    const { name, bytes } = await fileFrom(form);
    const image = await prepareImage(bytes);
    const db = getDatabase();
    const [same] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.sha256, image.sha256)).limit(1);
    if (same) throw new MediaError(`This image is already in the library as “${same.filename}”.`);
    const kind = requireStorageKind();
    const key = storageKeyFor(name, image.ext);
    const url = await putFile(kind, key, image.bytes, image.mime);
    stored = { kind, key, url };
    const filename = key.split("/").pop()!;
    const [row] = await db
      .insert(t.mediaAssets)
      .values({ storage: kind, storageKey: key, url, filename, mimeType: image.mime, byteSize: image.byteSize, width: image.width, height: image.height, alt: input.alt, folder: input.folder, sha256: image.sha256, uploadedBy: auth.session.admin.id })
      .returning();
    stored = undefined;
    await logActivity(db, { actorId: auth.session.admin.id, action: "media.upload", entityType: "media_assets", entityId: row.id, summary: `${auth.session.admin.name} uploaded “${filename}”` });
    return {
      status: "success",
      message: `Uploaded “${filename}” (${image.width} × ${image.height}).`,
      media: { id: row.id, url: row.url, alt: row.alt, width: image.width, height: image.height, folder: row.folder, filename },
    };
  } catch (e) {
    // The file was stored but the record could not be written: do not leave an orphan behind.
    if (stored) await removeFile(stored.kind, stored.key, stored.url).catch(() => {});
    return message(e);
  }
}

/** Changes an image's description (alt text) and folder. Applied at once (the site uses the new description). */
export async function updateMediaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("media.upload");
  if (!auth.ok) return auth.state;
  try {
    const id = z.uuid().parse(form.get("id"));
    const values = { alt: alt.parse(form.get("alt") ?? ""), folder: folder.parse(form.get("folder") ?? "") };
    const db = getDatabase();
    const [row] = await db.update(t.mediaAssets).set({ ...values, updatedAt: new Date() }).where(eq(t.mediaAssets.id, id)).returning();
    if (!row) throw new MediaError("Image not found.");
    await logActivity(db, { actorId: auth.session.admin.id, action: "media.update", entityType: "media_assets", entityId: id, summary: `${auth.session.admin.name} updated the details of “${row.filename}”` });
    refresh([cmsTags.media, cmsTags.all]);
    return { status: "success", message: "Saved. The website uses the new description now." };
  } catch (e) {
    return message(e);
  }
}

/**
 * Replaces an image's file, everywhere it is used (the record and its id stay; pages, drafts and article texts
 * follow). The previous file is removed unless an earlier version of some content still refers to it, so restoring
 * an old version never shows a broken image. The original images in public/ are never removed.
 */
export async function replaceMediaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("media.upload");
  if (!auth.ok) return auth.state;
  let stored: { kind: StorageKind; key: string; url: string } | undefined;
  try {
    const id = z.uuid().parse(form.get("id"));
    const db = getDatabase();
    const [old] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, id));
    if (!old) throw new MediaError("Image not found.");
    const { name, bytes } = await fileFrom(form);
    const image = await prepareImage(bytes);
    if (image.sha256 === old.sha256) throw new MediaError("That is the same image; nothing to replace.");
    const kind = requireStorageKind();
    const key = storageKeyFor(name, image.ext);
    const url = await putFile(kind, key, image.bytes, image.mime);
    stored = { kind, key, url };
    const filename = key.split("/").pop()!;
    await db.transaction(async (tx) => {
      await tx
        .update(t.mediaAssets)
        .set({ storage: kind, storageKey: key, url, filename, mimeType: image.mime, byteSize: image.byteSize, width: image.width, height: image.height, sha256: image.sha256, updatedAt: new Date() })
        .where(eq(t.mediaAssets.id, id));
      // Rich text refers to images by address: point live article texts and saved drafts at the new file.
      const swap = (column: unknown) => sql`replace(${column}::text, ${old.url}, ${url})::jsonb`;
      await tx.update(t.articles).set({ body: swap(t.articles.body) }).where(sql`strpos(${t.articles.body}::text, ${old.url}) > 0`);
      await tx.update(t.services).set({ details: swap(t.services.details) }).where(sql`strpos(${t.services.details}::text, ${old.url}) > 0`);
      await tx
        .update(t.contentRevisions)
        .set({ data: swap(t.contentRevisions.data) })
        .where(and(eq(t.contentRevisions.state, "draft"), sql`strpos(${t.contentRevisions.data}::text, ${old.url}) > 0`));
      await logActivity(tx, { actorId: auth.session.admin.id, action: "media.replace", entityType: "media_assets", entityId: id, summary: `${auth.session.admin.name} replaced “${old.filename}” with “${filename}”` });
    });
    stored = undefined;
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.contentRevisions)
      .where(sql`strpos(${t.contentRevisions.data}::text, ${old.url}) > 0`);
    if (!n) await removeFile(old.storage, old.storageKey, old.url).catch((e) => console.error("[media] old file not removed:", e instanceof Error ? e.message : e));
    refresh([cmsTags.all, cmsTags.media, cmsTags.articles, cmsTags.services, cmsTags.search]);
    return { status: "success", message: `Replaced. The website shows the new image (${image.width} × ${image.height}) everywhere it is used.` };
  } catch (e) {
    if (stored) await removeFile(stored.kind, stored.key, stored.url).catch(() => {});
    return message(e);
  }
}

/**
 * Deletes an image, only when nothing uses it (live content, drafts or article texts) and it is not one of the
 * original site images (those are part of the site's files).
 */
export async function deleteMediaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("media.delete");
  if (!auth.ok) return auth.state;
  try {
    const id = z.uuid().parse(form.get("id"));
    const db = getDatabase();
    const [row] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, id));
    if (!row) throw new MediaError("Image not found.");
    if (row.storage === "static") throw new MediaError("This is one of the original site images; it cannot be deleted (you can replace it).");
    const refs = await findMediaReferences(db, row);
    if (refs.length) throw new MediaError(`This image is in use (${refs.map((r) => r.where).join("; ")}). Choose another image there first.`);
    await db.transaction(async (tx) => {
      await tx.delete(t.mediaAssets).where(eq(t.mediaAssets.id, id));
      await logActivity(tx, { actorId: auth.session.admin.id, action: "media.delete", entityType: "media_assets", entityId: id, summary: `${auth.session.admin.name} deleted “${row.filename}”` });
    });
    await removeFile(row.storage, row.storageKey, row.url).catch((e) => console.error("[media] file not removed:", e instanceof Error ? e.message : e));
    refresh([cmsTags.media]);
    return { status: "success", message: `Deleted “${row.filename}”.` };
  } catch (e) {
    return message(e);
  }
}
