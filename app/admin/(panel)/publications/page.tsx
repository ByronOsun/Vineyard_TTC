import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { StatusBadges } from "@/components/admin/CollectionList";
import { AddItemButton, MoveButtons } from "@/components/admin/ListItemControls";
import { PublishManyButton } from "@/components/admin/PublishManyButton";
import { Card, PageHeader } from "@/components/admin/ui";
import { getWorkingCopy } from "@/lib/cms/publishing";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Publications" };

const kes = (n: unknown) => (typeof n === "number" ? `KES ${n.toLocaleString("en-GB")}` : "on request");

/** The books of the Publications marketplace, in catalogue order. */
export default function PublicationsAdminPage() {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const db = getDatabase();
        const rows = await db.select().from(t.books).orderBy(asc(t.books.position));
        const working = await Promise.all(rows.map((r) => getWorkingCopy(db, "books", r.id)));
        const ordered = rows.map((row, i) => ({ row, s: working[i].snapshot })).sort((a, b) => Number(a.s.position) - Number(b.s.position));
        const pending = rows.filter((r) => r.draftRevisionId || r.status !== "published").map((r) => r.id);
        return (
          <>
            <PageHeader
              title="Publications"
              description="The books of the Publications page and their order. Open a book to edit its page, prices and formats. The page introduction is edited under Pages → Publications."
              crumbs={["Publications"]}
              actions={<AddItemButton type="books" label="+ New book" openPath="/admin/publications/" />}
            />
            <Card>
              <div className="mb-4">
                <PublishManyButton type="books" ids={pending} label="Publish all book changes" />
              </div>
              <ul className="m-0 list-none space-y-3 p-0">
                {ordered.map(({ row, s }, i) => {
                  const formats = s.formats as Record<"hardcopy" | "ebook", { available: boolean; price: number | null }>;
                  return (
                    <li key={row.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <MoveButtons type="books" id={row.id} prevId={ordered[i - 1]?.row.id} nextId={ordered[i + 1]?.row.id} />
                      <div className="min-w-0 flex-1">
                        <Link href={`/admin/publications/${row.id}`} className="text-[15px] font-bold">
                          {String(s.title)}
                        </Link>
                        <div className="text-[13px] text-slate-600">
                          Hard copy: {formats.hardcopy.available ? kes(formats.hardcopy.price) : "not offered"} · Ebook: {formats.ebook.available ? kes(formats.ebook.price) : "not offered"}
                        </div>
                      </div>
                      <span className="flex flex-wrap gap-1">
                        <StatusBadges status={row.status} hasDraft={Boolean(row.draftRevisionId)} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
