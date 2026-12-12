"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { idle } from "@/lib/auth/form-state";
import { deleteInboxAction, setInboxStatusAction } from "@/lib/inbox/actions";
import { EmailStatus } from "./InboxBits";
import { FormMessage, secondaryButtonClass } from "./ui";

export type InboxRow = { id: string; name: string; email: string; title: string; detail?: string; status: string; emailStatus: string; createdAt: string };

/** The message list: select several to mark read/unread, archive, restore or delete. */
export function InboxList({ kind, rows, archived }: { kind: "contact" | "orders"; rows: InboxRow[]; archived: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [status, statusAction, statusPending] = useActionState(setInboxStatusAction, idle);
  const [deleted, deleteAction, deletePending] = useActionState(deleteInboxAction, idle);
  useEffect(() => {
    if (status.status === "success" || deleted.status === "success") {
      router.refresh();
      const t = window.setTimeout(() => setSelected([]), 0);
      return () => window.clearTimeout(t);
    }
  }, [status, deleted, router]);
  const all = rows.length > 0 && selected.length === rows.length;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const ids = selected.join(",");
  const pending = statusPending || deletePending;

  const bulk = (to: string, text: string) => (
    <form action={statusAction}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="ids" value={ids} />
      <input type="hidden" name="to" value={to} />
      <button type="submit" className={secondaryButtonClass} disabled={!selected.length || pending}>
        {text}
      </button>
    </form>
  );

  if (!rows.length) return <p className="m-0 text-[14px] text-slate-600">Nothing here.</p>;
  return (
    <div>
      <FormMessage state={status.status !== "idle" ? status : deleted} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="mr-2 flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={all} onChange={() => setSelected(all ? [] : rows.map((r) => r.id))} aria-label="Select all" />
          {selected.length ? `${selected.length} selected` : "Select"}
        </label>
        {archived ? bulk("restore", "Restore") : (
          <>
            {bulk("read", "Mark read")}
            {bulk("unread", "Mark unread")}
            {bulk("archived", "Archive")}
          </>
        )}
        <form
          action={deleteAction}
          onSubmit={(e) => {
            if (!window.confirm(`Delete ${selected.length} message(s) permanently? This cannot be undone.`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="ids" value={ids} />
          <button type="submit" className="px-2 text-[14px] font-semibold text-red-700 hover:underline disabled:opacity-40" disabled={!selected.length || pending}>
            Delete
          </button>
        </form>
      </div>
      <ul className="m-0 list-none divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white p-0">
        {rows.map((r) => {
          const unread = r.status === "unread";
          return (
            <li key={r.id} className={`flex items-start gap-3 px-3 py-2.5 ${unread ? "bg-sky-50/60" : ""}`}>
              <input type="checkbox" className="mt-1.5" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label={`Select message from ${r.name}`} />
              <Link href={`/admin/enquiries/${kind}/${r.id}`} className="min-w-0 flex-1 text-slate-800 hover:no-underline">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className={`truncate text-[15px] ${unread ? "font-bold" : "font-semibold"}`}>
                    {unread ? <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#1ba9ca] align-middle" aria-label="Unread" /> : null}
                    {r.name}
                  </span>
                  <span className="text-[13px] whitespace-nowrap text-slate-500">{r.createdAt}</span>
                </span>
                <span className="block truncate text-[14px] text-slate-700">
                  {r.title}
                  {r.detail ? <span className="text-slate-500"> · {r.detail}</span> : null}
                </span>
                <span className="mt-0.5 block">
                  <EmailStatus status={r.emailStatus} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
