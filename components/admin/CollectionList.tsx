import type { ReactNode } from "react";
import { EntityEditor, type EditorItem } from "./editor/EntityEditor";
import type { MediaOption } from "./editor/ImagePicker";
import type { FieldHints } from "./editor/JsonForm";
import { DeleteButton, MoveButtons } from "./ListItemControls";

export type CollectionRow = { id: string; status: string; draftRevisionId: string | null };

/** A status badge for lists. */
export function StatusBadges({ status, hasDraft, hidden, extra }: { status: string; hasDraft: boolean; hidden?: boolean; extra?: ReactNode }) {
  const pill = "rounded-full px-2 py-0.5 text-[12px] font-semibold";
  return (
    <>
      {status === "archived" ? <span className={`${pill} bg-slate-200 text-slate-700`}>Archived</span> : status !== "published" ? <span className={`${pill} bg-slate-200 text-slate-700`}>Not published</span> : null}
      {hidden ? <span className={`${pill} bg-slate-200 text-slate-700`}>Hidden</span> : null}
      {hasDraft ? <span className={`${pill} bg-amber-50 text-amber-900`}>Unpublished changes</span> : null}
      {extra}
    </>
  );
}

/**
 * Items edited in place (services, team members, counters): each in a collapsible panel with ↑/↓ (drafts),
 * Delete (only once it is not on the website) and its editor. Ordered by the position in each working copy.
 */
export function CollectionList({
  type,
  rows,
  items,
  hints,
  media,
  title,
  hiddenField,
}: {
  type: string;
  rows: CollectionRow[];
  items: EditorItem[];
  hints: FieldHints;
  media: MediaOption[];
  title: (snapshot: Record<string, unknown>) => string;
  hiddenField?: string;
}) {
  const ordered = items.map((item, i) => ({ item, row: rows[i] })).sort((a, b) => Number(a.item.snapshot.position) - Number(b.item.snapshot.position));
  if (!ordered.length) return <p className="text-[14px] text-slate-600">Nothing here yet.</p>;
  return (
    <div className="space-y-4">
      {ordered.map(({ item, row }, i) => (
        <details key={row.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-[15px] font-bold">
            {title(item.snapshot)}
            <StatusBadges status={row.status} hasDraft={Boolean(row.draftRevisionId)} hidden={hiddenField ? item.snapshot[hiddenField] === false : false} />
          </summary>
          <div className="my-3 flex flex-wrap items-center gap-4">
            <MoveButtons type={type} id={row.id} prevId={ordered[i - 1]?.row.id} nextId={ordered[i + 1]?.row.id} />
            {row.status !== "published" ? <DeleteButton type={type} id={row.id} name={title(item.snapshot)} /> : <span className="text-[13px] text-slate-500">To delete: unpublish first.</span>}
          </div>
          <EntityEditor item={item} hints={hints} media={media} />
        </details>
      ))}
    </div>
  );
}
