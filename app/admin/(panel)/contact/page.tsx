import type { Metadata } from "next";
import { AdminPage } from "@/components/admin/AdminPage";
import { EntityEditor } from "@/components/admin/editor/EntityEditor";
import { PageHeader } from "@/components/admin/ui";
import { settingHints } from "@/lib/admin/hints";
import { loadItem, loadMediaOptions } from "@/lib/cms/editor-data";

export const metadata: Metadata = { title: "Contact Information" };

/** Contact details and social media profiles (site settings; drafted, previewed and published like content). */
export default function ContactSettingsPage() {
  return (
    <AdminPage permission="settings.edit">
      {async () => {
        const [contact, social, media] = await Promise.all([loadItem("site_settings", "contact"), loadItem("site_settings", "social"), loadMediaOptions()]);
        return (
          <>
            <PageHeader
              title="Contact Information"
              description="Phone, WhatsApp, email and social profiles shown in the header, footer, home screen and contact links. Nothing is invented: leave unknown details empty."
              crumbs={["Contact Information"]}
            />
            <div className="space-y-8">
              <EntityEditor item={{ ...contact, previewPath: "/" }} hints={settingHints.contact} media={media} title="Contact details" />
              <EntityEditor item={{ ...social, previewPath: "/about" }} hints={settingHints.social} media={media} title="Social media profiles" />
            </div>
          </>
        );
      }}
    </AdminPage>
  );
}
