import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/LoginForm";
import { getSession } from "@/lib/auth/dal";
import { safeAdminPath } from "@/lib/auth/cookie";

export const metadata: Metadata = { title: "Admin Login" };
export const instant = false;

/** Administrator sign-in with a PIN. There is no registration page: accounts are created by an administrator. */
export default function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#0e1733] px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <Image src="/images/branding/vineyard-logo.png" alt="" width={193} height={80} priority className="mx-auto mb-4 block h-[80px] w-auto" />
        <p className="mt-0 mb-1 text-center text-[13px] font-semibold tracking-[0.18em] text-[#0b7a94] uppercase">Vineyard TTC</p>
        <h1 className="mt-0 mb-5 text-center text-[24px] font-bold text-slate-900">Admin Login</h1>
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
