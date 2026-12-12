import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { DeleteButton } from "@/components/admin/ListItemControls";
import { PageHeader } from "@/components/admin/ui";
import { bookHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Edit book" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One book: its page (quote, overview, sample pages), cover, formats and prices. */
export default function EditBookPage({ params }: PageProps<"/admin/publications/[id]">) {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const { id } = await params;
        if (!uuid.test(id)) notFound();
        const [row] = await getDatabase().select().from(t.books).where(eq(t.books.id, id));
        if (!row) notFound();
        const [item, media] = await Promise.all([loadItem("books", id, { canUnpublish: true }), loadMediaOptions()]);
        const title = String(item.snapshot.title);
        return (
          <>
            <PageHeader
              title={title}
              description="Save the draft, preview the book page, then publish. Orders use the published prices and formats."
              crumbs={["Publications", title]}
              actions={
                <span className="flex flex-wrap items-center gap-4">
                  <Link href="/admin/publications" className="text-[14px] font-semibold">
                    ← All books
                  </Link>
                  <Link href={`/admin/seo/book/${id}`} className="text-[14px] font-semibold">
                    SEO settings
                  </Link>
                  {row.status !== "published" ? <DeleteButton type="books" id={id} name={title} afterPath="/admin/publications" /> : null}
                </span>
              }
            />
            <EntityEditor item={item} hints={bookHints} media={media} />
          </>
        );
      }}
    </AdminPage>
  );
}
