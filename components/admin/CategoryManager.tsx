"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { idle } from "@/lib/auth/form-state";
import { categoryAction } from "@/lib/cms/editor-actions";
import { FormMessage, inputClass, secondaryButtonClass } from "./ui";

type Category = { id: string; name: string; articles: number };

/** Insights categories: add, rename, delete (applied at once; they are labels on the articles). */
export function CategoryManager({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(categoryAction, idle);
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  return (
    <div>
      <FormMessage state={state} />
      <ul className="m-0 mb-4 list-none space-y-2 p-0">
        {categories.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2">
            <form action={action} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="op" value="rename" />
              <input type="hidden" name="id" value={c.id} />
              <input name="name" defaultValue={c.name} aria-label={`Name of category ${c.name}`} className={`${inputClass} max-w-56`} required maxLength={60} />
              <button type="submit" className={secondaryButtonClass} disabled={pending}>
                Rename
              </button>
            </form>
            <span className="text-[13px] text-slate-500">
              {c.articles} article{c.articles === 1 ? "" : "s"}
            </span>
            <form
              action={action}
              onSubmit={(e) => {
                if (!window.confirm(`Delete the category "${c.name}"?${c.articles ? ` Its ${c.articles} article(s) will have no category.` : ""}`)) e.preventDefault();
              }}
            >
              <input type="hidden" name="op" value="delete" />
              <input type="hidden" name="id" value={c.id} />
              <button type="submit" className="text-[13px] font-semibold text-red-700 hover:underline" disabled={pending}>
                Delete
              </button>
            </form>
          </li>
        ))}
      </ul>
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="op" value="add" />
        <input name="name" placeholder="New category name" aria-label="New category name" className={`${inputClass} max-w-56`} required maxLength={60} />
        <button type="submit" className={secondaryButtonClass} disabled={pending}>
          + Add category
        </button>
      </form>
    </div>
  );
}
