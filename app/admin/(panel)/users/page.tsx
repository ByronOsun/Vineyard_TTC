import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateAdminForm, EditAdminForm } from "@/components/admin/AdminUserForms";
import { AccessDenied, Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { can, roleLabels } from "@/lib/auth/permissions";
import { listAdmins } from "@/lib/auth/service";
import { getDatabase } from "@/lib/db";

export const metadata: Metadata = { title: "Administrators" };

export default function UsersPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <Users />
    </Suspense>
  );
}

async function Users() {
  const { admin } = await requireSession();
  if (!can(admin.role, "admins.manage")) return <AccessDenied />;
  const admins = await listAdmins(getDatabase());
  const now = new Date();
  return (
    <>
      <PageHeader
        title="Administrators"
        description="People who can sign in to the CMS. Accounts are never deleted, only deactivated, so the activity log keeps its history."
        crumbs={["Administrators"]}
      />
      <div className="space-y-4">
        {admins.map((a) => (
          <Card key={a.id}>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="m-0 text-[17px] font-bold">
                  {a.name} {a.id === admin.id ? <span className="text-[13px] font-medium text-slate-500">(you)</span> : null}
                </h2>
                <p className="m-0 text-[14px] text-slate-600">{a.email}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-[12px] font-semibold">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">{roleLabels[a.role]}</span>
                <span className={`rounded-full px-2.5 py-1 ${a.isActive ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{a.isActive ? "Active" : "Deactivated"}</span>
                {a.lockedUntil && a.lockedUntil > now ? <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">Temporarily locked</span> : null}
                {a.mustChangePassword ? <span className="rounded-full bg-sky-50 px-2.5 py-1 text-sky-800">Temporary password</span> : null}
              </div>
            </div>
            <p className="mt-0 mb-2 text-[13px] text-slate-500">Last sign-in: {formatDateTime(a.lastLoginAt)}</p>
            <EditAdminForm admin={{ id: a.id, name: a.name, role: a.role, isActive: a.isActive }} isSelf={a.id === admin.id} />
          </Card>
        ))}
        <Card title="Add an administrator">
          <CreateAdminForm />
        </Card>
      </div>
    </>
  );
}
