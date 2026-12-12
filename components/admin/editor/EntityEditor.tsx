"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { idle } from "@/lib/auth/form-state";
import { saveDraftAction } from "@/lib/cms/editor-actions";
import { PublishControls } from "../PublishControls";
import { buttonClass, FormMessage } from "../ui";
import type { MediaOption } from "./ImagePicker";
import { JsonForm, type FieldHints } from "./JsonForm";

export type EditorItem = {
  type: string;
  id: string;
  snapshot: Record<string, unknown>;
  status: string;
  hasDraft: boolean;
  previewPath: string;
  canUnpublish?: boolean;
  canArchive?: boolean;
};

/**
 * Editing one item: the generic form, "Save draft" (validated on the server; the live site does not change), then the
 * publish controls (Preview, Publish, Discard, Unpublish) and a link to its version history.
 */
export function EntityEditor({ item, hints, media, title }: { item: EditorItem; hints?: FieldHints; media: MediaOption[]; title?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(item.snapshot);
  const [dirty, setDirty] = useState(false);
  const [state, action, pending] = useActionState(saveDraftAction, idle);

  useEffect(() => {
    if (state.status !== "success") return;
    const t = window.setTimeout(() => setDirty(false), 0);
    router.refresh();
    return () => window.clearTimeout(t);
  }, [state, router]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <form action={action} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {title ? <h2 className="mt-0 mb-4 text-[17px] font-bold">{title}</h2> : null}
        <FormMessage state={state} />
        <input type="hidden" name="type" value={item.type} />
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="json" value={JSON.stringify(value)} />
        <JsonForm
          value={value}
          onChange={(v) => {
            setValue(v);
            setDirty(true);
          }}
          hints={hints}
          media={media}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonClass} disabled={pending}>
            {pending ? "Saving…" : "Save draft"}
          </button>
          {dirty ? <span className="text-[13px] text-amber-800">Unsaved changes</span> : null}
        </div>
      </form>
      <div className="space-y-3">
        <PublishControls
          type={item.type}
          id={item.id}
          status={item.status}
          hasDraft={item.hasDraft}
          previewPath={item.previewPath}
          canUnpublish={item.canUnpublish}
          canArchive={item.canArchive}
        />
        <a href={`/admin/history/${item.type}/${encodeURIComponent(item.id)}`} className="block text-[14px] font-semibold">
          Version history →
        </a>
      </div>
    </div>
  );
}
