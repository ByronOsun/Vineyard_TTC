import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { CollectionList } from "@/components/admin/CollectionList";
import { AddItemButton } from "@/components/admin/ListItemControls";
import { PublishManyButton } from "@/components/admin/PublishManyButton";
import { Card, PageHeader } from "@/components/admin/ui";
import { counterHints, memberHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Team Members" };

/** The About page team (the only place team members appear) and the counters above it. */
export default function TeamEditorPage() {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const db = getDatabase();
        const [members, counters, media] = await Promise.all([
          db.select().from(t.teamMembers).orderBy(asc(t.teamMembers.position)),
          db.select().from(t.counters).orderBy(asc(t.counters.position)),
          loadMediaOptions(),
        ]);
        const [memberItems, counterItems] = await Promise.all([
          Promise.all(members.map((r) => loadItem("team_members", r.id))),
          Promise.all(counters.map((r) => loadItem("counters", r.id))),
        ]);
        const pending = (rows: { id: string; status: string; draftRevisionId: string | null }[]) => rows.filter((r) => r.draftRevisionId || r.status !== "published").map((r) => r.id);
        return (
          <>
            <PageHeader
              title="Team Members"
              description="The people in “Meet the team” on the About page, and the counters above it. The section headings are edited under Pages → About."
              crumbs={["Team Members"]}
              actions={<Link href="/api/preview?path=/about" target="_blank" className="text-[14px] font-semibold">Preview the About page ↗</Link>}
            />
            <Card title="Team members" className="mb-8">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <PublishManyButton type="team_members" ids={pending(members)} label="Publish all team changes" />
                <AddItemButton type="team_members" label="+ Add a team member" />
              </div>
              <CollectionList type="team_members" rows={members} items={memberItems} hints={memberHints} media={media} title={(s) => String(s.name)} hiddenField="visible" />
            </Card>
            <Card title="Counters (About page)">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <PublishManyButton type="counters" ids={pending(counters)} label="Publish all counter changes" />
                <AddItemButton type="counters" label="+ Add a counter" />
              </div>
              <CollectionList type="counters" rows={counters} items={counterItems} hints={counterHints} media={media} title={(s) => `${String(s.value)} ${String(s.label)}`} hiddenField="visible" />
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
