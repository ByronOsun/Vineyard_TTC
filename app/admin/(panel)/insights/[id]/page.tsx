import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { DeleteButton } from "@/components/admin/ListItemControls";
import { PageHeader } from "@/components/admin/ui";
import { articleHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Edit article" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Writing one Insights article: text, photo, category, schedule; then preview and publish. */
export default function EditArticlePage({ params }: PageProps<"/admin/insights/[id]">) {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const { id } = await params;
        if (!uuid.test(id)) notFound();
        const db = getDatabase();
        const [row] = await db.select().from(t.articles).where(eq(t.articles.id, id));
        if (!row) notFound();
        const [item, media, categories] = await Promise.all([
          loadItem("articles", id, { canUnpublish: true, canArchive: true }),
          loadMediaOptions(),
          db.select().from(t.articleCategories).orderBy(asc(t.articleCategories.name)),
        ]);
        const title = String(item.snapshot.title);
        return (
          <>
            <PageHeader
              title={title}
              description="Save the draft, preview it on the site, then publish. With a future publication date, the article appears on its own at that time after you publish."
              crumbs={["Vineyard Insights", title]}
              actions={
                <span className="flex flex-wrap items-center gap-4">
                  <Link href="/admin/insights" className="text-[14px] font-semibold">
                    ← All articles
                  </Link>
                  <Link href={`/admin/seo/article/${id}`} className="text-[14px] font-semibold">
                    SEO settings
                  </Link>
                  {row.status !== "published" ? <DeleteButton type="articles" id={id} name={title} afterPath="/admin/insights" /> : null}
                </span>
              }
            />
            <EntityEditor item={item} hints={articleHints(categories.map((c) => ({ value: c.id, label: c.name })))} media={media} />
          </>
        );
      }}
    </AdminPage>
  );
}
