"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { idle } from "@/lib/auth/form-state";
import { saveSeoAction } from "@/lib/cms/editor-actions";
import { buttonClass, FormMessage } from "../ui";
import type { MediaOption } from "./ImagePicker";
import { JsonForm } from "./JsonForm";

export type SeoValues = {
  title: string;
  description: string | null;
  canonicalUrl: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImageId: string | null;
  robotsIndex: boolean;
  robotsFollow: boolean;
};

/** SEO fields of one page, article or book (applied directly when saved; previous values kept as a version). */
export function SeoForm({ kind, entityId, initial, media }: { kind: string; entityId: string; initial: SeoValues; media: MediaOption[] }) {
  const router = useRouter();
  const [value, setValue] = useState<Record<string, unknown>>(initial);
  const [state, action, pending] = useActionState(saveSeoAction, idle);
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  const title = String(value.title ?? "");
  const description = String(value.description ?? "");
  return (
    <form action={action} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <FormMessage state={state} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="entityId" value={entityId} />
      <input type="hidden" name="json" value={JSON.stringify(value)} />
      <JsonForm
        value={value}
        onChange={setValue}
        media={media}
        hints={{
          title: { label: "Search title", help: `${title.length} characters (about 50–60 shows fully in search results).` },
          description: { label: "Meta description", kind: "textarea", optional: true, help: `${description.length} characters (about 150–160 shows fully). Empty: the site-wide description is used.` },
          canonicalUrl: { label: "Canonical address", optional: true, help: "Leave empty to use this page's own address (recommended; avoids duplicates)." },
          ogTitle: { label: "Social sharing title", optional: true, help: "Empty: the search title is used." },
          ogDescription: { label: "Social sharing description", kind: "textarea", optional: true, help: "Empty: the meta description is used." },
          ogImageId: { label: "Social sharing image", kind: "image", optional: true, help: "Empty: the site logo is used." },
          robotsIndex: { label: "Allow search engines to list this page" },
          robotsFollow: { label: "Allow search engines to follow its links" },
        }}
      />
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? "Saving…" : "Save SEO"}
      </button>
    </form>
  );
}
