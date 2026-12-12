import { asc, count, desc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminPage } from "@/components/admin/AdminPage";
import { CategoryManager } from "@/components/admin/CategoryManager";
import { StatusBadges } from "@/components/admin/CollectionList";
import { AddItemButton } from "@/components/admin/ListItemControls";
import { Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { getWorkingCopy } from "@/lib/cms/publishing";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Vineyard Insights" };

/** Insights articles (newest first) and their categories. */
export default function InsightsAdminPage() {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        await connection();
        const db = getDatabase();
        const [rows, categories, counts] = await Promise.all([
          db.select().from(t.articles).orderBy(desc(t.articles.publishedAt), desc(t.articles.createdAt)),
          db.select().from(t.articleCategories).orderBy(asc(t.articleCategories.name)),
          db.select({ id: t.articles.categoryId, n: count() }).from(t.articles).groupBy(t.articles.categoryId),
        ]);
        const working = await Promise.all(rows.map((r) => getWorkingCopy(db, "articles", r.id)));
        const names = new Map(categories.map((c) => [c.id, c.name]));
        const now = new Date();
        return (
          <>
            <PageHeader
              title="Vineyard Insights"
              description="Articles of the Insights page. Open one to write, preview, schedule and publish it. The listing wording is edited under Pages → Vineyard Insights."
              crumbs={["Vineyard Insights"]}
              actions={<AddItemButton type="articles" label="+ New article" openPath="/admin/insights/" />}
            />
            <Card title="Articles" className="mb-8">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="py-2 pr-4 font-semibold">Title</th>
                      <th className="py-2 pr-4 font-semibold">Category</th>
                      <th className="py-2 pr-4 font-semibold">Date</th>
                      <th className="py-2 font-semibold">State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const s = working[i].snapshot;
                      const at = typeof s.publishAt === "string" ? new Date(s.publishAt) : r.publishedAt;
                      const scheduled = r.status === "published" && r.publishAt && r.publishAt > now;
                      return (
                        <tr key={r.id} className="border-b border-slate-100 align-top">
                          <td className="py-2 pr-4">
                            <Link href={`/admin/insights/${r.id}`} className="font-semibold">
                              {String(s.title)}
                            </Link>
                            <div className="text-[12px] text-slate-500">/vineyard-insights/{String(s.slug)}</div>
                          </td>
                          <td className="py-2 pr-4">{(s.categoryId ? names.get(String(s.categoryId)) : undefined) ?? "—"}</td>
                          <td className="py-2 pr-4 whitespace-nowrap">{at ? formatDateTime(at) : "—"}</td>
                          <td className="flex flex-wrap gap-1 py-2">
                            <StatusBadges
                              status={r.status}
                              hasDraft={Boolean(r.draftRevisionId)}
                              extra={scheduled ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[12px] font-semibold text-sky-900">Scheduled</span> : r.status === "published" ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[12px] font-semibold text-emerald-900">Live</span> : null}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card title="Categories">
              <CategoryManager categories={categories.map((c) => ({ id: c.id, name: c.name, articles: counts.find((x) => x.id === c.id)?.n ?? 0 }))} />
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
