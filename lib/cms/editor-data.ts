import "server-only";
import { asc } from "drizzle-orm";
import type { EditorItem } from "@/components/admin/editor/EntityEditor";
import type { MediaOption } from "@/components/admin/editor/ImagePicker";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { entities, type EntityDef, type EntityType } from "./entities";
import { getWorkingCopy } from "./publishing";

/** Loads one item for an editor: its working copy (draft or live values), status and preview page. */
export async function loadItem(type: EntityType, id: string, options: { canUnpublish?: boolean; canArchive?: boolean } = {}): Promise<EditorItem> {
  const db = getDatabase();
  const def = entities[type] as EntityDef;
  const copy = await getWorkingCopy(db, type, id);
  return {
    type,
    id,
    snapshot: copy.snapshot,
    status: copy.status,
    hasDraft: copy.hasDraft,
    previewPath: await def.previewPath({ ...copy.row, ...copy.snapshot }, db),
    canUnpublish: options.canUnpublish ?? (def.hasStatus && type !== "pages" && type !== "page_sections"),
    canArchive: options.canArchive,
  };
}

/** Images for the image picker (the media library). */
export async function loadMediaOptions(): Promise<MediaOption[]> {
  const rows = await getDatabase().select().from(t.mediaAssets).orderBy(asc(t.mediaAssets.folder), asc(t.mediaAssets.filename));
  return rows.map((m) => ({ id: m.id, url: m.url, alt: m.alt, width: m.width, height: m.height, folder: m.folder, filename: m.filename }));
}
