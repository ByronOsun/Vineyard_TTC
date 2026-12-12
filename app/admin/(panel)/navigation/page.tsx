import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/AdminPage";
import type { EditorItem } from "@/components/admin/editor/EntityEditor";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { AddMenuItemForm, DeleteButton, MoveButtons } from "@/components/admin/ListItemControls";
import { PublishManyButton } from "@/components/admin/PublishManyButton";
import { Card, PageHeader } from "@/components/admin/ui";
import { navHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Navigation" };

const menus = [
  { key: "main", title: "Main menu (header bar and dropdowns)", preview: "/about" },
  { key: "footer", title: "Footer Quick Links", preview: "/about" },
  { key: "landing", title: "Home-screen menu", preview: "/" },
] as const;

type Row = typeof t.navigationItems.$inferSelect & { item: EditorItem };

/** The three menus. Changes are drafts until the menu is published; links are checked (no unsafe addresses). */
export default function NavigationPage() {
  return (
    <AdminPage permission="navigation.edit">
      {async () => {
        const db = getDatabase();
        const rows = await db.select().from(t.navigationItems).orderBy(asc(t.navigationItems.position));
        const [items, media] = await Promise.all([Promise.all(rows.map((r) => loadItem("navigation_items", r.id, { canUnpublish: true }))), loadMediaOptions()]);
        const all: Row[] = rows.map((r, i) => ({ ...r, item: items[i] }));
        const byPosition = (a: Row, b: Row) => Number(a.item.snapshot.position) - Number(b.item.snapshot.position);

        const renderItem = (r: Row, siblings: Row[], i: number, depth: number) => (
          <li key={r.id} className={depth ? "ml-6 border-l-2 border-slate-200 pl-4" : ""}>
            <details className="rounded-lg border border-slate-200 bg-white p-3">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-[14px]">
                <strong>{String(r.item.snapshot.label)}</strong>
                <span className="font-mono text-[12px] text-slate-500">{String(r.item.snapshot.href)}</span>
                {r.status !== "published" ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold">Not published</span> : null}
                {!r.item.snapshot.enabled ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold">Hidden</span> : null}
                {r.draftRevisionId ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Unpublished changes</span> : null}
              </summary>
              <div className="my-3 flex flex-wrap items-center gap-4">
                <MoveButtons type="navigation_items" id={r.id} prevId={siblings[i - 1]?.id} nextId={siblings[i + 1]?.id} />
                <DeleteButton type="navigation_items" id={r.id} name={String(r.item.snapshot.label)} />
              </div>
              <EntityEditor item={r.item} hints={navHints} media={media} />
            </details>
          </li>
        );

        return (
          <>
            <PageHeader title="Navigation" description="Edit, reorder, hide, add and remove menu items. Changes are drafts until you publish the menu." crumbs={["Navigation"]} />
            <div className="space-y-8">
              {menus.map((menu) => {
                const inMenu = all.filter((r) => r.menu === menu.key);
                const top = inMenu.filter((r) => !r.parentId).sort(byPosition);
                const pending = inMenu.filter((r) => r.draftRevisionId || r.status !== "published").map((r) => r.id);
                return (
                  <Card key={menu.key} title={menu.title}>
                    <div className="mb-4 flex flex-wrap items-center gap-4">
                      <PublishManyButton type="navigation_items" ids={pending} label="Publish menu changes" />
                      <a href={`/api/preview?path=${encodeURIComponent(menu.preview)}`} target="_blank" rel="noopener" className="text-[14px] font-semibold">
                        Preview ↗
                      </a>
                    </div>
                    <ul className="m-0 list-none space-y-2 p-0">
                      {top.map((r, i) => {
                        const children = inMenu.filter((c) => c.parentId === r.id).sort(byPosition);
                        return [
                          renderItem(r, top, i, 0),
                          ...children.map((c, j) => renderItem(c, children, j, 1)),
                          menu.key !== "footer" ? (
                            <li key={`${r.id}-add`} className="ml-6 pl-4">
                              <AddMenuItemForm menu={menu.key} parentId={r.id} label={`+ Add a dropdown item under “${String(r.item.snapshot.label)}”`} />
                            </li>
                          ) : null,
                        ];
                      })}
                    </ul>
                    <AddMenuItemForm menu={menu.key} label="+ Add a menu item" />
                  </Card>
                );
              })}
            </div>
          </>
        );
      }}
    </AdminPage>
  );
}
