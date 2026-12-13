import type { Metadata } from "next";
import { Suspense } from "react";
import { ChangePinForm } from "@/components/admin/ChangePinForm";
import { Card, formatDateTime, PageHeader } from "@/components/admin/ui";
import { requireSession } from "@/lib/auth/dal";
import { roleLabels } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: "My account" };

export default function AccountPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const { admin, expiresAt } = await requireSession({ allowPasswordChange: true });
  return (
    <>
      <PageHeader title="My account" crumbs={["My account"]} />
      {admin.mustChangePassword ? (
        <p role="alert" className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-[14px] text-amber-900">
          You signed in with a temporary PIN. Choose your own PIN to continue.
        </p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profile">
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
            <dt className="text-slate-500">Name</dt>
            <dd className="m-0">{admin.name}</dd>
            <dt className="text-slate-500">Email</dt>
            <dd className="m-0">{admin.email}</dd>
            <dt className="text-slate-500">Role</dt>
            <dd className="m-0">{roleLabels[admin.role]}</dd>
            <dt className="text-slate-500">Session ends</dt>
            <dd className="m-0">{formatDateTime(expiresAt)} at the latest, or after 30 minutes without activity</dd>
          </dl>
        </Card>
        <Card title={admin.hasPin ? "Change PIN" : "Set your PIN"}>
          <ChangePinForm hasPin={admin.hasPin} />
        </Card>
      </div>
    </>
  );
}
