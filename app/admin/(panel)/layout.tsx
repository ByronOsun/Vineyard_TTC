import { Suspense } from "react";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { adminNav } from "@/lib/admin/nav";
import { requireSession } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";

/** Admin screens reach the session at request time, so navigations wait for the server (not instant). */
export const instant = false;

/**
 * Signed-in shell: sidebar (sections permitted for the role) and header. The session is read inside Suspense
 * (Cache Components); without a valid session the visitor is redirected to the login page.
 */
export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<div className="p-8 text-slate-500">Loading…</div>}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const { admin } = await requireSession({ allowPasswordChange: true });
  const items = admin.mustChangePassword ? [] : adminNav.filter((i) => i.ready && can(admin.role, i.permission));
  return (
    <>
      <AdminSidebar items={items} />
      <div className="lg:pl-64">
        <AdminHeader name={admin.name} role={admin.role} />
        <main id="admin-main" className="mx-auto max-w-6xl px-4 py-8 lg:px-8">
          {children}
        </main>
      </div>
    </>
  );
}
