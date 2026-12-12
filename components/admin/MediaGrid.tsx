"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { inputClass } from "./ui";

export type MediaCard = { id: string; url: string; filename: string; alt: string; folder: string; width: number | null; height: number | null; byteSize: number; original: boolean };

const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

/** The library: search by name or description, filter by folder; each image opens its page. */
export function MediaGrid({ items, folders }: { items: MediaCard[]; folders: string[] }) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState("");
  const q = query.trim().toLowerCase();
  const shown = items.filter((m) => (!folder || m.folder === folder) && (!q || `${m.filename} ${m.alt}`.toLowerCase().includes(q)));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or description…" aria-label="Search images" className={`${inputClass} max-w-72`} />
        <select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder" className={`${inputClass} max-w-48`}>
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <span className="text-[13px] text-slate-600">
          {shown.length} of {items.length} images
        </span>
      </div>
      <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {shown.map((m) => (
          <li key={m.id}>
            <Link href={`/admin/media/${m.id}`} className="block overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-sm hover:border-[#1ba9ca]">
              <span className="relative block aspect-[4/3] bg-slate-100">
                <Image src={m.url} alt={m.alt} fill sizes="220px" className="object-contain" />
              </span>
              <span className="block px-3 py-2">
                <span className="block truncate text-[13px] font-semibold">{m.filename}</span>
                <span className="block text-[12px] text-slate-500">
                  {m.folder} · {m.width && m.height ? `${m.width}×${m.height} · ` : ""}
                  {size(m.byteSize)}
                  {m.original ? " · original" : ""}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
