import Link from "next/link";
import { logoutAction } from "@/lib/auth/actions";
import { roleLabels, type Role } from "@/lib/auth/permissions";

/** Top bar: the signed-in administrator, their role, account link and sign-out. */
export function AdminHeader({ name, role }: { name: string; role: Role }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-end gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-8">
      <Link href="/" className="mr-auto hidden text-[14px] font-medium text-slate-600 hover:text-slate-900 sm:inline lg:ml-0" target="_blank" rel="noopener">
        View website ↗
      </Link>
      <Link href="/admin/account" className="text-right leading-tight text-slate-900 hover:text-[#1d36b8]">
        <span className="block text-[14px] font-semibold">{name}</span>
        <span className="block text-[12px] text-slate-500">{roleLabels[role]}</span>
      </Link>
      <form action={logoutAction}>
        <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-[14px] font-semibold text-slate-700 hover:bg-slate-50">
          Sign out
        </button>
      </form>
    </header>
  );
}
