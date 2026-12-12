"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { idle } from "@/lib/auth/form-state";
import { publishManyAction } from "@/lib/cms/editor-actions";
import { buttonClass, FormMessage } from "./ui";

/** Publishes every pending change of a group at once (a page's sections, a menu, the home slides). */
export function PublishManyButton({ type, ids, label }: { type: string; ids: string[]; label: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(publishManyAction, idle);
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Publish ${ids.length} change${ids.length === 1 ? "" : "s"}? The website will show them immediately.`)) e.preventDefault();
      }}
    >
      <FormMessage state={state} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="ids" value={JSON.stringify(ids)} />
      <button type="submit" className={buttonClass} disabled={pending || !ids.length}>
        {pending ? "Publishing…" : ids.length ? `${label} (${ids.length})` : "Nothing to publish"}
      </button>
    </form>
  );
}
