import { and, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PublishControls } from "@/components/admin/PublishControls";
import { RestoreButton } from "@/components/admin/RestoreButton";
import { AccessDenied, Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { entities, isEntityType, type EntityDef } from "@/lib/cms/entities";
import { getWorkingCopy, PublishingError } from "@/lib/cms/publishing";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Versions" };

export default function HistoryPage({ params }: PageProps<"/admin/history/[type]/[id]">) {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <History params={params} />
    </Suspense>
  );
}

const stateLabel = { draft: "Draft (not published)", published: "Published (live)", superseded: "Earlier version", pending: "Draft (not published)" } as const;

/** Top-level fields whose values differ between two snapshots. */
function changedFields(a: Record<string, unknown> | undefined, b: Record<string, unknown>) {
  if (!a) return [];
  return Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

async function History({ params }: { params: PageProps<"/admin/history/[type]/[id]">["params"] }) {
  const { admin } = await requireSession();
  if (!can(admin.role, "content.edit")) return <AccessDenied />;
  const { type, id: rawId } = await params;
  if (!isEntityType(type)) notFound();
  const id = decodeURIComponent(rawId);
  const db = getDatabase();
  const def = entities[type] as EntityDef;
  let copy;
  try {
    copy = await getWorkingCopy(db, type, id);
  } catch (e) {
    if (e instanceof PublishingError) notFound();
    throw e;
  }
  const versions = await db
    .select({ r: t.contentRevisions, author: t.adminUsers.name })
    .from(t.contentRevisions)
    .leftJoin(t.adminUsers, eq(t.contentRevisions.createdBy, t.adminUsers.id))
    .where(and(eq(t.contentRevisions.entityType, type), eq(t.contentRevisions.entityId, id)))
    .orderBy(desc(t.contentRevisions.version));
  const previewPath = await def.previewPath(copy.row, db);

  return (
    <>
      <PageHeader title={def.name(copy.row)} description={`${def.label} · versions and publishing`} crumbs={["Unpublished changes", "Versions"]} />
      <div className="mb-6">
        <PublishControls
          type={type}
          id={id}
          status={copy.status}
          hasDraft={copy.hasDraft}
          previewPath={previewPath}
          canUnpublish={def.hasStatus && type !== "pages"}
          canArchive={type === "articles"}
        />
      </div>
      <Card title="Version history">
        {versions.length ? (
          <ol className="m-0 list-none divide-y divide-slate-100 p-0">
            {versions.map(({ r, author }, i) => {
              const older = versions[i + 1]?.r.data as Record<string, unknown> | undefined;
              const changes = changedFields(older, r.data as Record<string, unknown>);
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-[14px]">
                  <div>
                    <p className="m-0 font-semibold text-slate-900">
                      Version {r.version} · {stateLabel[r.state]}
                    </p>
                    <p className="m-0 text-slate-600">
                      {author ?? "System"} · {formatDateTime(r.createdAt)}
                      {r.note ? ` · ${r.note}` : ""}
                    </p>
                    {changes.length ? <p className="m-0 text-[13px] text-slate-500">Changed: {changes.join(", ")}</p> : null}
                  </div>
                  {r.state !== "draft" ? <RestoreButton type={type} id={id} version={r.version} /> : null}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="m-0 text-slate-600">No versions recorded yet.</p>
        )}
      </Card>
    </>
  );
}
