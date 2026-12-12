"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { authorise } from "@/lib/auth/authorise";
import type { FormState } from "@/lib/auth/form-state";
import { getDatabase } from "@/lib/db";
import { isEntityType, type EntityType } from "./entities";
import { discardDraft, publish, PublishingError, restoreVersion, unpublish } from "./publishing";
import { forgetPublishedSlugs } from "./slugs";

z.config({ jitless: true });

/**
 * Publishing actions used by the editors (Publish, Unpublish/Archive, Discard draft, Restore a version).
 * Each one checks the session and permission on the server, then refreshes only the cache tags of what changed, so
 * the public site shows the change immediately without a new deployment.
 */

function target(form: FormData): { type: EntityType; id: string } | null {
  const type = form.get("type");
  const id = form.get("id");
  if (!isEntityType(type) || typeof id !== "string" || !id || id.length > 100) return null;
  return { type, id };
}

/** Refresh the public pages that show this content (read-your-own-writes: visible on the next request). */
function refresh(tags: string[]) {
  for (const tag of new Set(tags)) if (tag) updateTag(tag);
  forgetPublishedSlugs();
}

const failed = (e: unknown): FormState => {
  if (e instanceof PublishingError) return { status: "error", message: e.message };
  console.error("[cms] publishing:", e instanceof Error ? e.message : e);
  return { status: "error", message: "Something went wrong. Nothing was changed." };
};

export async function publishAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.publish");
  if (!auth.ok) return auth.state;
  const item = target(form);
  if (!item) return { status: "error", message: "Invalid request." };
  try {
    const { tags } = await publish(getDatabase(), auth.session.admin, item.type, item.id);
    refresh(tags);
    return { status: "success", message: "Published. The website now shows this version." };
  } catch (e) {
    return failed(e);
  }
}

export async function unpublishAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.publish");
  if (!auth.ok) return auth.state;
  const item = target(form);
  if (!item) return { status: "error", message: "Invalid request." };
  const archive = form.get("archive") === "1";
  try {
    const { tags } = await unpublish(getDatabase(), auth.session.admin, item.type, item.id, { archive });
    refresh(tags);
    return { status: "success", message: archive ? "Archived. It is no longer on the website." : "Unpublished. It is no longer on the website." };
  } catch (e) {
    return failed(e);
  }
}

export async function discardDraftAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.edit");
  if (!auth.ok) return auth.state;
  const item = target(form);
  if (!item) return { status: "error", message: "Invalid request." };
  try {
    await discardDraft(getDatabase(), auth.session.admin, item.type, item.id);
    return { status: "success", message: "Draft discarded. The published version is unchanged." };
  } catch (e) {
    return failed(e);
  }
}

export async function restoreVersionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.restore");
  if (!auth.ok) return auth.state;
  const item = target(form);
  const version = z.coerce.number().int().positive().safeParse(form.get("version"));
  if (!item || !version.success) return { status: "error", message: "Invalid request." };
  try {
    await restoreVersion(getDatabase(), auth.session.admin, item.type, item.id, version.data);
    return { status: "success", message: `Version ${version.data} is now the draft. Preview it, then publish to put it live.` };
  } catch (e) {
    return failed(e);
  }
}
