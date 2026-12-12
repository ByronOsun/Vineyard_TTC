import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/AdminPage";
import { MediaDeleteButton, MediaDetailsForm, MediaReplaceForm } from "@/components/admin/MediaForms";
import { Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { findMediaReferences } from "@/lib/media/references";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Image" };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
const storageNames = { static: "Original site file (public/)", local: "Local development storage", blob: "Vercel Blob (retired)", supabase: "Supabase Storage" } as const;

/** One image: preview, facts, where it is used, description, replace, delete. */
export default function MediaItemPage({ params }: PageProps<"/admin/media/[id]">) {
  return (
    <AdminPage permission="media.upload">
      {async () => {
        const { id } = await params;
        if (!uuid.test(id)) notFound();
        const db = getDatabase();
        const [m] = await db.select().from(t.mediaAssets).where(eq(t.mediaAssets.id, id));
        if (!m) notFound();
        const [refs, folders, uploader] = await Promise.all([
          findMediaReferences(db, m),
          db.selectDistinct({ folder: t.mediaAssets.folder }).from(t.mediaAssets),
          m.uploadedBy ? db.select({ name: t.adminUsers.name }).from(t.adminUsers).where(eq(t.adminUsers.id, m.uploadedBy)) : Promise.resolve([]),
        ]);
        return (
          <>
            <PageHeader
              title={m.filename}
              crumbs={["Media Library", m.filename]}
              actions={
                <Link href="/admin/media" className="text-[14px] font-semibold">
                  ← All images
                </Link>
              }
            />
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <div className="space-y-6">
                <Card>
                  <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:24px_24px]">
                    <Image src={m.url} alt={m.alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-contain" />
                  </div>
                  <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
                    <dt className="font-semibold">Size</dt>
                    <dd className="m-0">
                      {m.width} × {m.height} pixels · {size(m.byteSize)} · {m.mimeType}
                    </dd>
                    <dt className="font-semibold">Address</dt>
                    <dd className="m-0 break-all">{m.url}</dd>
                    <dt className="font-semibold">Stored in</dt>
                    <dd className="m-0">{storageNames[m.storage]}</dd>
                    <dt className="font-semibold">Added</dt>
                    <dd className="m-0">
                      {formatDateTime(m.createdAt)}
                      {uploader[0] ? ` by ${uploader[0].name}` : m.storage === "static" ? " (imported from the original site)" : ""}
                    </dd>
                  </dl>
                </Card>
                <Card title={refs.length ? `Used in ${refs.length} place${refs.length === 1 ? "" : "s"}` : "Not used anywhere"}>
                  {refs.length ? (
                    <ul className="m-0 space-y-1 pl-5 text-[14px]">
                      {refs.map((r) => (
                        <li key={`${r.where}${r.href}`}>
                          <Link href={r.href}>{r.where}</Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="m-0 text-[14px] text-slate-600">No page, draft or article uses this image.</p>
                  )}
                </Card>
              </div>
              <div className="space-y-6">
                <Card title="Details">
                  <MediaDetailsForm id={m.id} alt={m.alt} folder={m.folder} folders={folders.map((f) => f.folder).sort()} />
                </Card>
                <Card title="Replace">
                  <MediaReplaceForm id={m.id} usedIn={refs.length} />
                </Card>
                <Card title="Delete">
                  {m.storage === "static" ? (
                    <p className="m-0 text-[14px] text-slate-600">This is one of the original site images; it cannot be deleted. It can be replaced.</p>
                  ) : refs.length ? (
                    <p className="m-0 text-[14px] text-slate-600">In use, so it cannot be deleted. Choose another image in the places listed first.</p>
                  ) : (
                    <MediaDeleteButton id={m.id} filename={m.filename} />
                  )}
                </Card>
              </div>
            </div>
          </>
        );
      }}
    </AdminPage>
  );
}
