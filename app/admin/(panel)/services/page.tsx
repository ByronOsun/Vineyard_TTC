import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { CollectionList } from "@/components/admin/CollectionList";
import { AddItemButton } from "@/components/admin/ListItemControls";
import { PublishManyButton } from "@/components/admin/PublishManyButton";
import { Card, PageHeader } from "@/components/admin/ui";
import { serviceHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Services" };

/** The services of the Services page "What we offer" grid. */
export default function ServicesEditorPage() {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const rows = await getDatabase().select().from(t.services).orderBy(asc(t.services.position));
        const [media, ...items] = await Promise.all([loadMediaOptions(), ...rows.map((r) => loadItem("services", r.id))]);
        const pending = rows.filter((r) => r.draftRevisionId || r.status !== "published").map((r) => r.id);
        return (
          <>
            <PageHeader
              title="Services"
              description="The services listed in the “What we offer” grid on the Services page. The section's heading and photo are edited under Pages → Services."
              crumbs={["Services"]}
              actions={<Link href="/api/preview?path=/services" target="_blank" className="text-[14px] font-semibold">Preview the Services page ↗</Link>}
            />
            <Card>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <PublishManyButton type="services" ids={pending} label="Publish all service changes" />
                <AddItemButton type="services" label="+ Add a service" />
              </div>
              <CollectionList type="services" rows={rows} items={items} hints={serviceHints} media={media} title={(s) => String(s.title)} />
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
