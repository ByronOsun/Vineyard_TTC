import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { Card, PageHeader } from "@/components/admin/ui";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Pages" };

export default function PagesListPage() {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const db = getDatabase();
        const pages = await db.select().from(t.pages).orderBy(asc(t.pages.path));
        const sections = await db.select({ pageId: t.pageSections.pageId, draft: t.pageSections.draftRevisionId, status: t.pageSections.status }).from(t.pageSections);
        return (
          <>
            <PageHeader title="Pages" description="The website's pages and their sections. Addresses never change; sections can be edited and shown or hidden." crumbs={["Pages"]} />
            <Card>
              <table className="w-full border-collapse text-left text-[14px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] tracking-wide text-slate-500 uppercase">
                    <th className="py-2 pr-4 font-semibold">Page</th>
                    <th className="py-2 pr-4 font-semibold">Address</th>
                    <th className="py-2 pr-4 font-semibold">Sections</th>
                    <th className="py-2 font-semibold">Unpublished changes</th>
                  </tr>
                </thead>
                <tbody>
                  {pages.map((p) => {
                    const own = sections.filter((s) => s.pageId === p.id);
                    const pending = own.filter((s) => s.draft || s.status !== "published").length + (p.draftRevisionId ? 1 : 0);
                    return (
                      <tr key={p.id} className="border-b border-slate-100">
                        <td className="py-2 pr-4 font-semibold">
                          <Link href={p.key === "home" ? "/admin/homepage" : `/admin/pages/${p.key}`}>{p.title}</Link>
                        </td>
                        <td className="py-2 pr-4 font-mono text-[13px] text-slate-600">{p.path}</td>
                        <td className="py-2 pr-4">{own.length}</td>
                        <td className="py-2">{pending ? <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-900">{pending}</span> : "—"}</td>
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

