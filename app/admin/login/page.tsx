import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/LoginForm";
import { getSession } from "@/lib/auth/dal";
import { safeAdminPath } from "@/lib/auth/cookie";

export const metadata: Metadata = { title: "Sign in" };
export const instant = false;

/** Administrator sign-in. There is no registration page: accounts are created by a Super Administrator. */
export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#0e1733] px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <p className="mt-0 mb-1 text-[13px] font-semibold tracking-[0.18em] text-[#1ba9ca] uppercase">Vineyard TTC</p>
        <h1 className="mt-0 mb-6 text-[24px] font-bold text-slate-900">Sign in to the CMS</h1>
        <Suspense fallback={<div className="h-48" aria-busy="true" />}>
          <Gate searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Gate({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const session = await getSession();
  if (session) redirect("/admin/dashboard");
  const next = safeAdminPath((await searchParams).next);
  return <LoginForm next={next} />;
}
