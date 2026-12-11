"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { AdminNavItem } from "@/lib/admin/nav";

/** Sidebar navigation (only the sections the role may use). Collapses into a toggle below 1024px. */
export function AdminSidebar({ items }: { items: readonly AdminNavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="fixed top-3 left-3 z-40 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0e1733] px-3 text-[14px] font-semibold text-white lg:hidden"
        aria-expanded={open}
        aria-controls="admin-sidebar"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Close menu" : "Menu"}
      </button>
      <nav
        id="admin-sidebar"
        aria-label="Admin"
        className={`fixed inset-y-0 left-0 z-30 w-64 overflow-y-auto bg-[#0e1733] px-3 pt-16 pb-6 text-white transition-transform lg:translate-x-0 lg:pt-6 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <Link href="/admin/dashboard" className="mb-6 block px-3 text-[18px] font-bold text-white hover:text-white" onClick={() => setOpen(false)}>
          Vineyard <span className="text-[#1ba9ca]">CMS</span>
        </Link>
        <ul className="m-0 list-none space-y-1 p-0">
          {items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={`block rounded-lg border-l-4 px-3 py-2 text-[14px] font-medium transition ${
                    active ? "border-[#1ba9ca] bg-white/10 text-white" : "border-transparent text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-8 px-3 text-[12px] text-slate-400">More sections appear here as they are completed.</p>
      </nav>
    </>
  );
}
