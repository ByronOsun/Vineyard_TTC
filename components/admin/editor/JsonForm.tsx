"use client";

import dynamic from "next/dynamic";
import { markupToRich, richToMarkup } from "@/lib/cms/rich-markup";
import type { Rich } from "@/lib/content/types";
import { inputClass } from "../ui";
import { ImagePicker, type MediaOption } from "./ImagePicker";

// The rich text editor is loaded only on the screens that use it.
const RichTextEditor = dynamic(() => import("./RichTextEditor").then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="h-72 rounded-lg border border-slate-300 bg-slate-50" />,
});

/**
 * A generic editor for CMS content: renders a form for any JSON value, field by field.
 * - strings → text box (or a larger box for long text), numbers → number box, booleans → switch;
 * - `…Id` → image picker; `…Ids` → a list of images;
 * - arrays → lists you can add to, remove from and reorder; objects → grouped fields;
 * - fields marked `rich` → text where **bold** and new lines are kept; `richdoc` → the rich text editor;
 * - `datetime` → date and time (stored as an ISO time, or none).
 * Hints (by path, with `*` for list positions) set labels, help text, kinds and hidden fields.
 * The server validates everything again when the draft is saved.
 */
export type FieldHint = {
  label?: string;
  help?: string;
  kind?: "text" | "textarea" | "rich" | "richdoc" | "datetime" | "number" | "boolean" | "image" | "images" | "select";
  options?: { value: string; label: string }[];
  hidden?: boolean;
  /** For images: may be empty. */
  optional?: boolean;
};
export type FieldHints = Record<string, FieldHint>;

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const humanise = (key: string) =>
  key
    .replace(/Ids?$/, (m) => (m === "Ids" ? " images" : " image"))
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\bhref\b/i, "Link")
    .replace(/\bog\b/i, "Social sharing");

/** An ISO time as the value of a datetime-local box (this computer's time zone). */
function toLocalInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const hintFor = (hints: FieldHints, path: string) => hints[path.replace(/\[\d+\]/g, ".*").replace(/^\./, "")] ?? {};

/** A blank value with the same shape (for "Add" in a list). */
function blankLike(v: Json): Json {
  if (typeof v === "string") return "";
  if (typeof v === "number") return 0;
  if (typeof v === "boolean") return v;
  if (Array.isArray(v)) return [];
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k.endsWith("Id") ? x : blankLike(x)]));
  return null;
}

function ListControls({ index, length, onMove, onRemove }: { index: number; length: number; onMove: (to: number) => void; onRemove: () => void }) {
  const btn = "rounded border border-slate-300 bg-white px-2 py-0.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <span className="flex gap-1">
      <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(index - 1)} aria-label="Move up">
        ↑
      </button>
      <button type="button" className={btn} disabled={index === length - 1} onClick={() => onMove(index + 1)} aria-label="Move down">
        ↓
      </button>
      <button type="button" className={`${btn} text-red-700`} onClick={onRemove} aria-label="Remove">
        Remove
      </button>
    </span>
  );
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function Field({ name, path, value, onChange, hints, media }: { name: string; path: string; value: Json; onChange: (v: Json) => void; hints: FieldHints; media: MediaOption[] }) {
  const hint = hintFor(hints, path);
  if (hint.hidden) return null;
  const label = hint.label ?? humanise(name);
  const help = hint.help ? <span className="mt-1 block text-[13px] text-slate-500">{hint.help}</span> : null;
  const id = `f${path.replace(/[^\w]/g, "_")}`;
  const kind =
    hint.kind ??
    (name.endsWith("Ids") ? "images" : name.endsWith("Id") ? "image" : typeof value === "boolean" ? "boolean" : typeof value === "number" ? "number" : undefined);

  if (kind === "image")
    return (
      <div className="mb-4">
        <span className="mb-1 block text-[14px] font-semibold text-slate-800">{label}</span>
        <ImagePicker value={(value as string | null) ?? null} onChange={(v) => onChange(v)} media={media} allowNone={hint.optional} label={label.toLowerCase()} />
        {help}
      </div>
    );
  if (kind === "images") {
    const list = (value as string[]) ?? [];
    return (
      <fieldset className="mb-4 rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-[14px] font-semibold text-slate-800">{label}</legend>
        {list.map((imgId, i) => (
          <div key={`${imgId}-${i}`} className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <ImagePicker value={imgId} onChange={(v) => onChange(list.map((x, j) => (j === i ? (v ?? x) : x)))} media={media} label={`${label.toLowerCase()} ${i + 1}`} />
            <ListControls index={i} length={list.length} onMove={(to) => onChange(move(list, i, to))} onRemove={() => onChange(list.filter((_, j) => j !== i))} />
          </div>
        ))}
        <button type="button" className="text-[13px] font-semibold text-[#1d36b8] hover:underline" onClick={() => onChange([...list, list[list.length - 1] ?? media[0]?.id ?? ""])}>
          + Add image
        </button>
        {help}
      </fieldset>
    );
  }
  if (kind === "boolean")
    return (
      <label className="mb-4 flex items-center gap-2 text-[14px] font-semibold text-slate-800">
        <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4" />
        {label}
        {help}
      </label>
    );
  if (kind === "number")
    return (
      <label className="mb-4 block" htmlFor={id}>
        <span className="mb-1 block text-[14px] font-semibold text-slate-800">{label}</span>
        <input
          id={id}
          type="number"
          min={0}
          className={`${inputClass} max-w-40`}
          value={value === null ? "" : Number(value ?? 0)}
          placeholder={hint.optional ? "none" : undefined}
          onChange={(e) => onChange(e.target.value === "" ? (hint.optional ? null : 0) : Number(e.target.value))}
        />
        {help}
      </label>
    );
  if (kind === "rich")
    return (
      <label className="mb-4 block" htmlFor={id}>
        <span className="mb-1 block text-[14px] font-semibold text-slate-800">{label}</span>
        <textarea id={id} rows={4} className={inputClass} value={richToMarkup(value as Rich)} onChange={(e) => onChange(markupToRich(e.target.value) as Json)} />
        <span className="mt-1 block text-[13px] text-slate-500">{hint.help ?? "Put **two asterisks** around bold words; a new line makes a line break."}</span>
      </label>
    );
  if (kind === "richdoc")
    return (
      <div className="mb-4">
        <span className="mb-1 block text-[14px] font-semibold text-slate-800">{label}</span>
        <RichTextEditor value={value as never} onChange={(doc) => onChange(doc as Json)} media={media} label={label} />
        {help}
      </div>
    );
  if (kind === "datetime") {
    // Shown and entered in this computer's time zone; stored as an exact time (ISO).
    const local = typeof value === "string" ? toLocalInput(value) : "";
    return (
      <label className="mb-4 block" htmlFor={id}>
        <span className="mb-1 block text-[14px] font-semibold text-slate-800">
          {label}
          <span className="ml-1 font-normal text-slate-500">(optional)</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <input id={id} type="datetime-local" className={`${inputClass} max-w-64`} value={local} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />
          {value ? (
            <button type="button" className="text-[13px] font-semibold text-[#1d36b8] hover:underline" onClick={() => onChange(null)}>
              Clear
            </button>
          ) : null}
        </span>
        {help}
      </label>
    );
  }
  if (kind === "select")
    return (
      <label className="mb-4 block" htmlFor={id}>
        <span className="mb-1 block text-[14px] font-semibold text-slate-800">{label}</span>
        <select id={id} className={inputClass} value={String(value ?? "")} onChange={(e) => onChange(hint.optional && !e.target.value ? null : e.target.value)}>
          {hint.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {help}
      </label>
    );

  if (Array.isArray(value)) {
    const list = value;
    const simple = list.every((x) => typeof x === "string") && !(list[0] && typeof list[0] === "object");
    return (
      <fieldset className="mb-4 rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-[14px] font-semibold text-slate-800">{label}</legend>
        {list.map((item, i) => (
          <div key={i} className={simple ? "mb-2 flex items-start gap-2" : "mb-3 rounded-lg bg-slate-50 p-3"}>
            {simple ? (
              <>
                <textarea
                  aria-label={`${label} ${i + 1}`}
                  rows={String(item).length > 90 ? 3 : 1}
                  className={inputClass}
                  value={String(item)}
                  onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))}
                />
                <ListControls index={i} length={list.length} onMove={(to) => onChange(move(list, i, to))} onRemove={() => onChange(list.filter((_, j) => j !== i))} />
              </>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-slate-600">
                    {label} {i + 1}
                  </span>
                  <ListControls index={i} length={list.length} onMove={(to) => onChange(move(list, i, to))} onRemove={() => onChange(list.filter((_, j) => j !== i))} />
                </div>
                <Fields value={item} onChange={(v) => onChange(list.map((x, j) => (j === i ? v : x)))} path={`${path}[${i}]`} hints={hints} media={media} />
              </>
            )}
          </div>
        ))}
        <button
          type="button"
          className="text-[13px] font-semibold text-[#1d36b8] hover:underline"
          onClick={() => onChange([...list, list.length ? blankLike(list[list.length - 1]) : ""])}
        >
          + Add
        </button>
        {help}
      </fieldset>
    );
  }
  if (value && typeof value === "object")
    return (
      <fieldset className="mb-4 rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-[14px] font-semibold text-slate-800">{label}</legend>
        <Fields value={value} onChange={onChange} path={path} hints={hints} media={media} />
        {help}
      </fieldset>
    );

  const text = (value as string | null) ?? "";
  const long = hint.kind === "textarea" || text.length > 90;
  // Optional fields are stored as null ("no value"); emptying the box saves null again, not an empty string.
  const nullable = value === null || hint.optional;
  const set = (v: string) => onChange(nullable && !v.trim() ? null : v);
  return (
    <label className="mb-4 block" htmlFor={id}>
      <span className="mb-1 block text-[14px] font-semibold text-slate-800">
        {label}
        {nullable ? <span className="ml-1 font-normal text-slate-500">(optional)</span> : null}
      </span>
      {long ? (
        <textarea id={id} rows={Math.min(10, Math.ceil(text.length / 90) + 1)} className={inputClass} value={text} onChange={(e) => set(e.target.value)} />
      ) : (
        <input id={id} className={inputClass} value={text} onChange={(e) => set(e.target.value)} />
      )}
      {help}
    </label>
  );
}

function Fields({ value, onChange, path, hints, media }: { value: Json; onChange: (v: Json) => void; path: string; hints: FieldHints; media: MediaOption[] }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return <Field name="value" path={path} value={value} onChange={onChange} hints={hints} media={media} />;
  return (
    <>
      {Object.entries(value).map(([k, v]) => (
        <Field key={k} name={k} path={`${path}.${k}`} value={v} onChange={(nv) => onChange({ ...value, [k]: nv })} hints={hints} media={media} />
      ))}
    </>
  );
}

export function JsonForm({ value, onChange, hints = {}, media }: { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; hints?: FieldHints; media: MediaOption[] }) {
  return <Fields value={value as Json} onChange={(v) => onChange(v as Record<string, unknown>)} path="" hints={hints} media={media} />;
}
