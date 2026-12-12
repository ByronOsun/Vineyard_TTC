import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { SeoForm } from "@/components/admin/editor/SeoForm";
import { PageHeader } from "@/components/admin/ui";
import { loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Edit SEO" };

export default function EditSeoPage({ params }: PageProps<"/admin/seo/[kind]/[id]">) {
  return (
    <AdminPage permission="seo.edit">
      {async () => {
        const { kind, id } = await params;
        if (!["page", "article", "book"].includes(kind) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
        const db = getDatabase();
        const table = kind === "page" ? t.pages : kind === "article" ? t.articles : t.books;
        const [row] = await db.select().from(table).where(eq(table.id, id));
        if (!row) notFound();
        const [seo] = await db.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, kind), eq(t.seoMetadata.entityId, id)));
        const media = await loadMediaOptions();
        return (
          <>
            <PageHeader title={`SEO: ${row.title}`} crumbs={["SEO Settings", row.title]} />
            <SeoForm
              kind={kind}
              entityId={id}
              media={media}
              initial={{
                title: seo?.title ?? row.title,
                description: seo?.description ?? null,
                canonicalUrl: seo?.canonicalUrl ?? null,
                ogTitle: seo?.ogTitle ?? null,
                ogDescription: seo?.ogDescription ?? null,
                ogImageId: seo?.ogImageId ?? null,
                robotsIndex: seo?.robotsIndex ?? true,
                robotsFollow: seo?.robotsFollow ?? true,
              }}
            />
          </>
        );
      }}
    </AdminPage>
  );
}
