"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { idle } from "@/lib/auth/form-state";
import { deleteInboxAction, retryEmailAction, setInboxStatusAction } from "@/lib/inbox/actions";
import { buttonClass, FormMessage, secondaryButtonClass } from "./ui";

type Props = { kind: "contact" | "orders"; id: string; status: string; emailStatus: string };

/** Opening an unread message marks it read (quietly; not logged as a deliberate change). */
export function MarkReadOnOpen({ kind, id, unread }: { kind: Props["kind"]; id: string; unread: boolean }) {
  const router = useRouter();
  const [state, action] = useActionState(setInboxStatusAction, idle);
  const done = useRef(false);
  useEffect(() => {
    if (!unread || done.current) return;
    done.current = true;
    const f = new FormData();
    f.set("kind", kind);
    f.set("id", id);
    f.set("to", "read");
    f.set("quiet", "1");
    startTransition(() => action(f));
  }, [unread, kind, id, action]);
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  return null;
}

export function MessageActions({ kind, id, status, emailStatus }: Props) {
  const router = useRouter();
  const [s1, statusAction, p1] = useActionState(setInboxStatusAction, idle);
  const [s2, deleteAction, p2] = useActionState(deleteInboxAction, idle);
  const [s3, retryAction, p3] = useActionState(retryEmailAction, idle);
  useEffect(() => {
    if (s2.status === "success") router.push(`/admin/enquiries?box=${kind}`);
  }, [s2, kind, router]);
  useEffect(() => {
    if (s1.status === "success" || s3.status !== "idle") router.refresh();
  }, [s1, s3, router]);
  const hidden = (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
    </>
  );
  const shown = s3.status !== "idle" ? s3 : s1.status !== "idle" ? s1 : s2;
  return (
    <div className="space-y-3">
      <FormMessage state={shown} />
      <div className="flex flex-wrap items-center gap-2">
        {status === "archived" ? (
          <form action={statusAction}>
            {hidden}
            <input type="hidden" name="to" value="restore" />
            <button type="submit" className={secondaryButtonClass} disabled={p1}>
              Restore from archive
            </button>
          </form>
        ) : (
          <>
            <form action={statusAction}>
              {hidden}
              <input type="hidden" name="to" value="unread" />
              <button type="submit" className={secondaryButtonClass} disabled={p1}>
                Mark unread
              </button>
            </form>
            <form action={statusAction}>
              {hidden}
              <input type="hidden" name="to" value="archived" />
              <button type="submit" className={secondaryButtonClass} disabled={p1}>
                Archive
              </button>
            </form>
          </>
        )}
        {emailStatus !== "sent" ? (
          <form action={retryAction}>
            {hidden}
            <button type="submit" className={buttonClass} disabled={p3}>
              {p3 ? "Sending…" : "Send the email again"}
            </button>
          </form>
        ) : null}
        <form
          action={deleteAction}
          onSubmit={(e) => {
            if (!window.confirm("Delete this message permanently? This cannot be undone.")) e.preventDefault();
          }}
        >
          {hidden}
          <button type="submit" className="px-2 text-[14px] font-semibold text-red-700 hover:underline" disabled={p2}>
            Delete
          </button>
        </form>
      </div>
    </div>
  );
}
