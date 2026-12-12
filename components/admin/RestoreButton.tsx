"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { idle } from "@/lib/auth/form-state";
import { restoreVersionAction } from "@/lib/cms/publish-actions";
import { FormMessage } from "./ui";

/** Makes an earlier version the draft again (it is not published until someone publishes it). */
export function RestoreButton({ type, id, version }: { type: string; id: string; version: number }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(restoreVersionAction, idle);
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Make version ${version} the draft? The published version does not change until you publish.`)) e.preventDefault();
      }}
    >
      <FormMessage state={state} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <button type="submit" disabled={pending} className="text-[13px] font-semibold text-[#1d36b8] hover:underline disabled:opacity-60">
        {pending ? "Restoring…" : "Restore as draft"}
      </button>
    </form>
  );
}
