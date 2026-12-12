import { Suspense, type ReactNode } from "react";
import { requireSession } from "@/lib/auth/dal";
import { can, type Permission } from "@/lib/auth/permissions";
import { AccessDenied } from "./ui";

/** An admin screen: waits for the session inside Suspense, checks the permission, then renders the content. */
export function AdminPage({ permission, children }: { permission: Permission; children: () => Promise<ReactNode> }) {
  return (
    <Suspense fallback={<p className="text-slate-500">Loading…</p>}>
      <Gate permission={permission} render={children} />
    </Suspense>
  );
}

async function Gate({ permission, render }: { permission: Permission; render: () => Promise<ReactNode> }) {
  const { admin } = await requireSession();
  if (!can(admin.role, permission)) return <AccessDenied />;
  return <>{await render()}</>;
}
