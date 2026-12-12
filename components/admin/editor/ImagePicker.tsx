"use client";

import Image from "next/image";
import { useState } from "react";
import { createPortal } from "react-dom";
import { MediaUploadForm } from "../MediaForms";
import { secondaryButtonClass } from "../ui";

export type MediaOption = { id: string; url: string; alt: string; width: number | null; height: number | null; folder: string; filename: string };

/** Chooses an image from the media library (a grid of thumbnails in a dialog). */
export function ImagePicker({
  value,
  onChange,
  media,
  allowNone = false,
  label,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  media: MediaOption[];
  allowNone?: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  // Images uploaded from this picker (until the page reloads with the full library).
  const [added, setAdded] = useState<MediaOption[]>([]);
  const all = [...added.filter((a) => !media.some((m) => m.id === a.id)), ...media];
  const current = all.find((m) => m.id === value);
  const shown = all.filter((m) => !query || `${m.filename} ${m.alt} ${m.folder}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative block h-16 w-24 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
          {current ? <Image src={current.url} alt="" fill sizes="96px" className="object-cover" /> : <span className="flex h-full items-center justify-center text-[12px] text-slate-500">No image</span>}
        </span>
        <span className="text-[13px] text-slate-600">{current ? current.filename : "None selected"}</span>
        <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)} aria-label={`Choose ${label}`}>
          Choose image
        </button>
        {allowNone && value ? (
          <button type="button" className="text-[13px] font-semibold text-red-700 hover:underline" onClick={() => onChange(null)}>
            Remove
          </button>
        ) : null}
      </div>
      {/* Rendered at the end of the page, outside the editor's form: the dialog contains its own upload form. */}
      {open
        ? createPortal(
        <div role="dialog" aria-modal="true" aria-label={`Choose ${label}`} className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4" onClick={() => setOpen(false)}>
          <div className="max-h-[85dvh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="m-0 text-[18px] font-bold">Choose {label}</h2>
              <input
                type="search"
                placeholder="Search images…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-[14px]"
                autoFocus
              />
              <span className="flex gap-2">
                <button type="button" className={secondaryButtonClass} aria-expanded={uploading} onClick={() => setUploading((v) => !v)}>
                  {uploading ? "Cancel upload" : "Upload a new image"}
                </button>
                <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
                  Close
                </button>
              </span>
            </div>
            {uploading ? (
              <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <MediaUploadForm
                  compact
                  folders={[...new Set(all.map((m) => m.folder))].sort()}
                  onUploaded={(m) => {
                    setAdded((list) => [m, ...list]);
                    onChange(m.id);
                    setUploading(false);
                    setOpen(false);
                  }}
                />
              </div>
            ) : null}
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 md:grid-cols-4">
              {shown.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(m.id);
                      setOpen(false);
                    }}
                    className={`block w-full overflow-hidden rounded-lg border-2 text-left ${m.id === value ? "border-[#1ba9ca]" : "border-transparent hover:border-slate-300"}`}
                  >
                    <span className="relative block aspect-[4/3] bg-slate-100">
                      <Image src={m.url} alt={m.alt} fill sizes="200px" className="object-cover" />
                    </span>
                    <span className="block truncate px-2 py-1 text-[12px] text-slate-600">{m.filename}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>,
            document.body,
          )
        : null}
    </div>
  );
}
