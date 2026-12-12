"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { idle, type FormState } from "@/lib/auth/form-state";
import { discardDraftAction, publishAction, unpublishAction } from "@/lib/cms/publish-actions";
import { buttonClass, FormMessage, secondaryButtonClass } from "./ui";

type Props = {
  type: string;
  id: string;
  /** draft | published | archived (settings: always published). */
  status: string;
  hasDraft: boolean;
  previewPath: string;
  canUnpublish?: boolean;
  canArchive?: boolean;
};

const statusLabel: Record<string, string> = { draft: "Not published", pending: "Not published", published: "Published", archived: "Archived" };

/** Preview, Publish, Unpublish/Archive and Discard draft for one item, with confirmation and the result shown. */
export function PublishControls({ type, id, status, hasDraft, previewPath, canUnpublish = true, canArchive = false }: Props) {
  const router = useRouter();
  const [pubState, pub, publishing] = useActionState(publishAction, idle);
  const [unpubState, unpub, unpublishing] = useActionState(unpublishAction, idle);
  const [discState, disc, discarding] = useActionState(discardDraftAction, idle);
  const latest: FormState = [pubState, unpubState, discState].find((s) => s.status !== "idle") ?? idle;
  // The result of the latest action, shown for a few seconds only: an old "Published" message must not stay on
  // screen after later changes (e.g. a restored version that is not published yet).
  const [message, setMessage] = useState<FormState>(idle);
  useEffect(() => {
    if (latest.status === "idle") return;
    const show = window.setTimeout(() => setMessage(latest), 0);
    const hide = window.setTimeout(() => setMessage(idle), latest.status === "success" ? 6000 : 12000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [latest]);

  // Show the new state of the item after any successful action.
  useEffect(() => {
    if ([pubState, unpubState, discState].some((s) => s.status === "success")) router.refresh();
  }, [pubState, unpubState, discState, router]);

  const hidden = (
    <>
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const confirmSubmit = (message: string) => (e: React.FormEvent) => {
    if (!window.confirm(message)) e.preventDefault();
  };
  const busy = publishing || unpublishing || discarding;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <FormMessage state={message} />
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
        <span className={`rounded-full px-2.5 py-1 ${status === "published" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
          {statusLabel[status] ?? status}
        </span>
        {hasDraft ? <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-900">Unpublished changes saved</span> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <a className={secondaryButtonClass} href={`/api/preview?path=${encodeURIComponent(previewPath)}`} target="_blank" rel="noopener">
          Preview ↗
        </a>
        {hasDraft || status !== "published" ? (
          <form action={pub} onSubmit={confirmSubmit("Publish now? The website will show this version immediately.")}>
            {hidden}
            <button type="submit" className={buttonClass} disabled={busy}>
              {publishing ? "Publishing…" : "Publish"}
            </button>
          </form>
        ) : null}
        {hasDraft ? (
          <form action={disc} onSubmit={confirmSubmit("Discard the unpublished changes? The published version stays as it is.")}>
            {hidden}
            <button type="submit" className={secondaryButtonClass} disabled={busy}>
              {discarding ? "Discarding…" : "Discard changes"}
            </button>
          </form>
        ) : null}
        {canUnpublish && status === "published" ? (
          <form action={unpub} onSubmit={confirmSubmit("Unpublish? It will disappear from the website (it stays in the CMS).")}>
            {hidden}
            <button type="submit" className={secondaryButtonClass} disabled={busy}>
              {unpublishing ? "Unpublishing…" : "Unpublish"}
            </button>
          </form>
        ) : null}
        {canArchive && status !== "archived" ? (
          <form action={unpub} onSubmit={confirmSubmit("Archive? It will disappear from the website and from the lists of current content.")}>
            {hidden}
            <input type="hidden" name="archive" value="1" />
            <button type="submit" className={secondaryButtonClass} disabled={busy}>
              Archive
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
