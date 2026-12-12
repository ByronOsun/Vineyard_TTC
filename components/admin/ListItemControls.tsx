"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { idle } from "@/lib/auth/form-state";
import { createItemAction, deleteItemAction, moveItemAction } from "@/lib/cms/editor-actions";
import { buttonClass, Field, FormMessage, inputClass, secondaryButtonClass } from "./ui";

function useRefreshOnSuccess(status: string) {
  const router = useRouter();
  useEffect(() => {
    if (status === "success") router.refresh();
  }, [status, router]);
}

/** ↑ / ↓: swaps this item with its neighbour (saved as drafts; publish to apply). */
export function MoveButtons({ type, id, prevId, nextId }: { type: string; id: string; prevId?: string; nextId?: string }) {
  const [state, action, pending] = useActionState(moveItemAction, idle);
  useRefreshOnSuccess(state.status);
  const btn = "rounded border border-slate-300 bg-white px-2 py-0.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <span className="inline-flex items-center gap-1">
      {(
        [
          ["↑", prevId, "Move up"],
          ["↓", nextId, "Move down"],
        ] as const
      ).map(([sign, other, label]) => (
        <form key={label} action={action}>
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="otherId" value={other ?? ""} />
          <button type="submit" className={btn} disabled={!other || pending} aria-label={label}>
            {sign}
          </button>
        </form>
      ))}
      {state.status === "error" ? <span className="text-[12px] text-red-700">{state.message}</span> : null}
    </span>
  );
}

/** Deletes an item after confirmation; with `afterPath`, then goes there (from the item's own editor). */
export function DeleteButton({ type, id, name, afterPath }: { type: string; id: string; name: string; afterPath?: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(deleteItemAction, idle);
  useEffect(() => {
    if (state.status !== "success") return;
    if (afterPath) router.push(afterPath);
    else router.refresh();
  }, [state, afterPath, router]);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="text-[13px] font-semibold text-red-700 hover:underline disabled:opacity-60" disabled={pending}>
        {pending ? "Deleting…" : "Delete"}
      </button>
      {state.status === "error" ? <span className="ml-2 text-[12px] text-red-700">{state.message}</span> : null}
    </form>
  );
}

/** Adds a home slide as a copy of an existing one (not published until you publish it). */
export function AddSlideButton({ template }: { template: Record<string, unknown> }) {
  const [state, action, pending] = useActionState(createItemAction, idle);
  useRefreshOnSuccess(state.status);
  return (
    <form action={action}>
      <FormMessage state={state} />
      <input type="hidden" name="type" value="homepage_slides" />
      <input type="hidden" name="json" value={JSON.stringify({ ...template, kicker: "New slide", enabled: true })} />
      <button type="submit" className={secondaryButtonClass} disabled={pending}>
        {pending ? "Adding…" : "+ Add a slide"}
      </button>
    </form>
  );
}

/** Adds a menu item (or a dropdown item under `parentId`), not published until you publish the menu. */
export function AddMenuItemForm({ menu, parentId, label }: { menu: string; parentId?: string; label: string }) {
  const [state, action, pending] = useActionState(createItemAction, idle);
  const [text, setText] = useState("");
  const [href, setHref] = useState("");
  const [external, setExternal] = useState(false);
  useRefreshOnSuccess(state.status);
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-[13px] font-semibold text-[#1d36b8]">{label}</summary>
      <form action={action} className="mt-3 grid gap-x-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <FormMessage state={state} />
        <input type="hidden" name="type" value="navigation_items" />
        <input type="hidden" name="menu" value={menu} />
        {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
        <input type="hidden" name="json" value={JSON.stringify({ label: text, href, external, enabled: true })} />
        <Field label="Text">
          <input className={inputClass} value={text} onChange={(e) => setText(e.target.value)} required />
        </Field>
        <Field label="Link" hint="/page, /page#section, https://, mailto: or tel:">
          <input className={inputClass} value={href} onChange={(e) => setHref(e.target.value)} required />
        </Field>
        <div className="mb-4 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={external} onChange={(e) => setExternal(e.target.checked)} /> New tab
          </label>
          <button type="submit" className={buttonClass} disabled={pending}>
            {pending ? "Adding…" : "Add"}
          </button>
        </div>
      </form>
    </details>
  );
}

/**
 * Adds a new, unpublished item of `type` (service, team member, counter, article, book). With `openPath`, goes to its
 * editor (`openPath` + the new id); otherwise the list refreshes.
 */
export function AddItemButton({ type, label, openPath }: { type: string; label: string; openPath?: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(createItemAction, idle);
  useEffect(() => {
    if (state.status !== "success") return;
    const id = (state as { id?: string }).id;
    if (openPath && id) router.push(`${openPath}${id}`);
    else router.refresh();
  }, [state, openPath, router]);
  return (
    <form action={action}>
      {state.status === "error" ? <FormMessage state={state} /> : null}
      <input type="hidden" name="type" value={type} />
      <button type="submit" className={secondaryButtonClass} disabled={pending}>
        {pending ? "Adding…" : label}
      </button>
    </form>
  );
}
