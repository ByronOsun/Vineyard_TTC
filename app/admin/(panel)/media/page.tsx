import { asc, desc } from "drizzle-orm";
import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/AdminPage";
import { MediaUploadForm } from "@/components/admin/MediaForms";
import { MediaGrid } from "@/components/admin/MediaGrid";
import { Card, PageHeader } from "@/components/admin/ui";
import { storageKind } from "@/lib/media/storage";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Media Library" };

/** Every image of the site: upload, find, and open an image to edit its description, replace or delete it. */
export default function MediaLibraryPage() {
  return (
    <AdminPage permission="media.upload">
      {async () => {
        const rows = await getDatabase().select().from(t.mediaAssets).orderBy(desc(t.mediaAssets.createdAt), asc(t.mediaAssets.filename));
        const folders = [...new Set(rows.map((r) => r.folder))].sort();
        return (
          <>
            <PageHeader
              title="Media Library"
              description={`Images used on the website. New uploads are stored ${storageKind() === "supabase" ? "in Supabase Storage" : storageKind() === "unsupported" ? "nowhere yet (storage is not configured)" : "locally (development storage)"}; the original site images stay part of the site's files.`}
              crumbs={["Media Library"]}
            />
            <div className="mb-8">
              <MediaUploadForm folders={folders} />
            </div>
            <Card>
              <MediaGrid
                folders={folders}
                items={rows.map((r) => ({ id: r.id, url: r.url, filename: r.filename, alt: r.alt, folder: r.folder, width: r.width, height: r.height, byteSize: r.byteSize, original: r.storage === "static" }))}
              />
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
