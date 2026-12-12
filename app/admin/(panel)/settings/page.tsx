import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/AdminPage";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { PageHeader } from "@/components/admin/ui";
import { settingHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";

export const metadata: Metadata = { title: "General Settings" };

/**
 * Organisation details and footer wording. Infrastructure settings (database, email provider, storage keys) are
 * deliberately not here: they live in the hosting provider's environment settings and can never be viewed in the CMS.
 */
export default function GeneralSettingsPage() {
  return (
    <AdminPage permission="settings.edit">
      {async () => {
        const [organisation, footer, media] = await Promise.all([loadItem("site_settings", "organisation"), loadItem("site_settings", "footer"), loadMediaOptions()]);
        return (
          <>
            <PageHeader
              title="General Settings"
              description="Organisation name and description, and the footer. Email, database and storage credentials are kept in the hosting settings, not in the CMS."
              crumbs={["General Settings"]}
            />
            <div className="space-y-8">
              <EntityEditor item={{ ...organisation, previewPath: "/about" }} hints={settingHints.organisation} media={media} title="Organisation" />
              <EntityEditor item={{ ...footer, previewPath: "/about" }} hints={settingHints.footer} media={media} title="Footer" />
            </div>
          </>
        );
      }}
    </AdminPage>
  );
}
