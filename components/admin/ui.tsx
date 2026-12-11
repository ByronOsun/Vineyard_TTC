import type { ReactNode } from "react";
import type { FormState } from "@/lib/auth/form-state";

/** Small building blocks for admin screens (server-safe; no hooks). */

export const inputClass =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] text-slate-900 shadow-sm outline-none transition focus:border-[#1ba9ca] focus:ring-3 focus:ring-[#1ba9ca]/25 disabled:bg-slate-100";
export const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#0e1733] px-4 py-2 text-[14px] font-semibold text-white transition hover:bg-[#1d36b8] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#1ba9ca] disabled:cursor-progress disabled:opacity-60";
export const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-[14px] font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#1ba9ca]";

export function PageHeader({ title, description, crumbs = [], actions }: { title: string; description?: string; crumbs?: string[]; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <nav aria-label="Breadcrumb" className="mb-1 text-[13px] text-slate-500">
          <ol className="m-0 flex list-none flex-wrap gap-1 p-0">
            {["Admin", ...crumbs].map((c, i, all) => (
              <li key={c + i}>
                {c}
                {i < all.length - 1 ? <span className="mx-1 text-slate-400">/</span> : null}
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="m-0 text-[26px] font-bold text-slate-900">{title}</h1>
        {description ? <p className="mt-1 mb-0 max-w-2xl text-[15px] text-slate-600">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      {title ? <h2 className="mt-0 mb-4 text-[17px] font-bold text-slate-900">{title}</h2> : null}
      {children}
    </section>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state.status === "idle") return null;
  const ok = state.status === "success";
  return (
    <p role={ok ? "status" : "alert"} className={`mb-4 rounded-lg px-3 py-2 text-[14px] ${ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
      {state.message}
    </p>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-[14px] font-semibold text-slate-800">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[13px] text-slate-500">{hint}</span> : null}
      {error ? <span className="mt-1 block text-[13px] text-red-700">{error}</span> : null}
    </label>
  );
}

export function AccessDenied() {
  return (
    <Card title="Access denied">
      <p className="m-0 text-[15px] text-slate-700">Your role does not include this section. Ask a Super Administrator if you need access.</p>
    </Card>
  );
}

export function formatDateTime(d: Date | null | undefined) {
  return d ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(d) : "—";
}
