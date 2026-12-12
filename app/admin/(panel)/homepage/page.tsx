import { and, asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { AddSlideButton, DeleteButton, MoveButtons } from "@/components/admin/ListItemControls";
import { PublishManyButton } from "@/components/admin/PublishManyButton";
import { Card, PageHeader } from "@/components/admin/ui";
import { sectionHints, slideHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";

export const metadata: Metadata = { title: "Homepage" };

const landingNames: Record<string, string> = { search: "Search pill (“What we offer?”)", cta: "Book Now button", settings: "Slide timing" };

/** The one-screen home poster: its rotating slides, the search pill, Book Now and the slide timing. */
export default function HomepageEditorPage() {
  return (
    <AdminPage permission="content.edit">
      {async () => {
        const db = getDatabase();
        const [home] = await db.select().from(t.pages).where(eq(t.pages.key, "home"));
        const [slides, landing, media] = await Promise.all([
          db.select().from(t.homepageSlides).orderBy(asc(t.homepageSlides.position)),
          db.select().from(t.pageSections).where(and(eq(t.pageSections.pageId, home.id))).orderBy(asc(t.pageSections.position)),
          loadMediaOptions(),
        ]);
        const [slideItems, landingItems] = await Promise.all([
          Promise.all(slides.map((s) => loadItem("homepage_slides", s.id, { canUnpublish: true }))),
          Promise.all(landing.map((s) => loadItem("page_sections", s.id))),
        ]);
        // Order by the position in each slide's working copy (moves are drafts until published).
        const ordered = slideItems.map((item, i) => ({ item, row: slides[i] })).sort((a, b) => Number(a.item.snapshot.position) - Number(b.item.snapshot.position));
        const pendingSlides = slides.filter((s) => s.draftRevisionId || s.status !== "published").map((s) => s.id);
        const pendingLanding = landing.filter((s) => s.draftRevisionId).map((s) => s.id);
        return (
          <>
            <PageHeader
              title="Homepage"
              description="The one-screen home poster. Its menu is edited under Navigation (home-screen menu)."
              crumbs={["Homepage"]}
              actions={<Link href="/api/preview?path=/" target="_blank" className="text-[14px] font-semibold">Preview the home screen ↗</Link>}
            />
            <Card title="Rotating slides" className="mb-8">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <PublishManyButton type="homepage_slides" ids={pendingSlides} label="Publish slide changes" />
                <AddSlideButton template={slideItems[0]?.snapshot ?? {}} />
              </div>
              <div className="space-y-4">
                {ordered.map(({ item, row }, i) => (
                  <details key={row.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-[15px] font-bold">
                      Slide {i + 1}: {String(item.snapshot.kicker)}
                      {row.status !== "published" ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[12px] font-semibold">Not published</span> : null}
                      {!item.snapshot.enabled ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[12px] font-semibold">Hidden</span> : null}
                      {row.draftRevisionId ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-900">Unpublished changes</span> : null}
                    </summary>
                    <div className="my-3 flex flex-wrap items-center gap-4">
                      <MoveButtons type="homepage_slides" id={row.id} prevId={ordered[i - 1]?.row.id} nextId={ordered[i + 1]?.row.id} />
                      <DeleteButton type="homepage_slides" id={row.id} name={`Slide ${i + 1}`} />
                    </div>
                    <EntityEditor item={item} hints={slideHints} media={media} />
                  </details>
                ))}
              </div>
            </Card>
            <Card title="Search pill, Book Now and timing">
              <div className="mb-4">
                <PublishManyButton type="page_sections" ids={pendingLanding} label="Publish these changes" />
              </div>
              <div className="space-y-6">
                {landing.map((s, i) => (
                  <div key={s.id}>
                    <h3 className="mt-0 mb-2 text-[15px] font-bold">{landingNames[s.key] ?? s.key}</h3>
                    <EntityEditor item={landingItems[i]} hints={{ ...sectionHints, visible: { hidden: true }, "data.href": { label: "Link" }, "data.label": { label: "Text" } }} media={media} />
                  </div>
                ))}
              </div>
            </Card>
          </>
        );
      }}
    </AdminPage>
  );
}
