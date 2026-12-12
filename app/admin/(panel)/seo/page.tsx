import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { Card, PageHeader } from "@/components/admin/ui";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "SEO Settings" };

/** Every page, article and book with its search title and description. */
export default function SeoListPage() {
  return (
    <AdminPage permission="seo.edit">
      {async () => {
        const db = getDatabase();
        const [pages, articles, books, seo] = await Promise.all([
          db.select().from(t.pages).orderBy(asc(t.pages.path)),
          db.select().from(t.articles).orderBy(asc(t.articles.title)),
          db.select().from(t.books).orderBy(asc(t.books.position)),
          db.select().from(t.seoMetadata),
        ]);
        const rows = [
          ...pages.map((p) => ({ kind: "page", id: p.id, name: p.title, path: p.path })),
          ...articles.map((a) => ({ kind: "article", id: a.id, name: a.title, path: `/vineyard-insights/${a.slug}` })),
          ...books.map((b) => ({ kind: "book", id: b.id, name: b.title, path: `/publications/${b.slug}` })),
        ];
        return (
          <>
            <PageHeader title="SEO Settings" description="Search titles, descriptions and social sharing for every page, article and book. Unpublished content never appears in the sitemap." crumbs={["SEO Settings"]} />
            <Card>
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] tracking-wide text-slate-500 uppercase">
                    <th className="py-2 pr-4 font-semibold">Content</th>
                    <th className="py-2 pr-4 font-semibold">Search title</th>
                    <th className="py-2 pr-4 font-semibold">Description</th>
                    <th className="py-2 font-semibold">Indexed</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const s = seo.find((x) => x.entityType === r.kind && x.entityId === r.id);
                    return (
                      <tr key={`${r.kind}:${r.id}`} className="border-b border-slate-100 align-top">
                        <td className="py-2 pr-4">
                          <Link href={`/admin/seo/${r.kind}/${r.id}`} className="font-semibold">
                            {r.name}
                          </Link>
                          <span className="block font-mono text-[12px] text-slate-500">{r.path}</span>
                        </td>
                        <td className="py-2 pr-4">{s?.title ?? "—"}</td>
                        <td className="py-2 pr-4 text-slate-600">{s?.description ? `${s.description.slice(0, 90)}${s.description.length > 90 ? "…" : ""}` : "Site-wide description"}</td>
                        <td className="py-2">{s?.robotsIndex === false ? "No" : "Yes"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
