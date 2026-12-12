"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { idle } from "@/lib/auth/form-state";
import { deleteMediaAction, replaceMediaAction, updateMediaAction, uploadMediaAction, type UploadState } from "@/lib/media/actions";
import { buttonClass, Field, FormMessage, inputClass, secondaryButtonClass } from "./ui";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
const LIMIT = 4 * 1024 * 1024;

/** A file box that warns at once about files that are too large or of the wrong kind (the server checks again). */
function FileInput({ id, onProblem, required = true }: { id: string; onProblem: (p: string | null) => void; required?: boolean }) {
  return (
    <input
      id={id}
      name="file"
      type="file"
      accept={ACCEPT}
      required={required}
      className="block w-full text-[14px] file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:font-semibold"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (!f) return onProblem(null);
        if (f.size > LIMIT) return onProblem(`This file is ${(f.size / 1048576).toFixed(1)} MB; the limit is 4 MB.`);
        if (!ACCEPT.split(",").includes(f.type)) return onProblem("Use a JPEG, PNG, WebP or AVIF image (SVG is not accepted).");
        onProblem(null);
      }}
    />
  );
}

/** Upload a new image. `onUploaded` receives the new image (the image picker selects it). */
export function MediaUploadForm({ folders, onUploaded, compact = false }: { folders: string[]; onUploaded?: (m: NonNullable<UploadState["media"]>) => void; compact?: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(uploadMediaAction, idle as UploadState);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const ids = useId();
  useEffect(() => {
    if (state.status !== "success" || !state.media) return;
    form.current?.reset();
    if (onUploaded) onUploaded(state.media);
    else router.refresh();
  }, [state, onUploaded, router]);
  return (
    <form ref={form} action={action} className={compact ? "" : "rounded-xl border border-slate-200 bg-white p-5 shadow-sm"}>
      <FormMessage state={state} />
      <div className={compact ? "grid gap-x-4 sm:grid-cols-2" : "grid gap-x-4 lg:grid-cols-[1.2fr_1.5fr_1fr_auto] lg:items-start"}>
        <Field label="Image file" hint="JPEG, PNG, WebP or AVIF, up to 4 MB. Location and camera data are removed.">
          <FileInput id={`${ids}-file`} onProblem={setProblem} />
        </Field>
        <Field label="Description (alternative text)" hint="What the image shows, for people who cannot see it.">
          <input name="alt" className={inputClass} required maxLength={300} />
        </Field>
        <Field label="Folder" hint="Pick one, or type a new name.">
          <input name="folder" className={inputClass} list={`${ids}-folders`} placeholder="uploads" maxLength={40} />
          <datalist id={`${ids}-folders`}>
            {folders.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </Field>
        <div className={compact ? "" : "lg:pt-7"}>
          <button type="submit" className={buttonClass} disabled={pending || Boolean(problem)}>
            {pending ? "Uploading…" : "Upload"}
          </button>
        </div>
      </div>
      {problem ? <p className="m-0 text-[13px] font-semibold text-red-700">{problem}</p> : null}
    </form>
  );
}

function useRefresh(status: string) {
  const router = useRouter();
  useEffect(() => {
    if (status === "success") router.refresh();
  }, [status, router]);
}

/** Description and folder. */
export function MediaDetailsForm({ id, alt, folder, folders }: { id: string; alt: string; folder: string; folders: string[] }) {
  const [state, action, pending] = useActionState(updateMediaAction, idle);
  const ids = useId();
  useRefresh(state.status);
  return (
    <form action={action}>
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <Field label="Description (alternative text)" hint="Read aloud by screen readers wherever the image appears.">
        <textarea name="alt" className={inputClass} rows={2} required maxLength={300} defaultValue={alt} />
      </Field>
      <Field label="Folder">
        <input name="folder" className={inputClass} list={`${ids}-folders`} defaultValue={folder} maxLength={40} />
        <datalist id={`${ids}-folders`}>
          {folders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </Field>
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? "Saving…" : "Save details"}
      </button>
    </form>
  );
}

/** Replace the file everywhere the image is used. */
export function MediaReplaceForm({ id, usedIn }: { id: string; usedIn: number }) {
  const [state, action, pending] = useActionState(replaceMediaAction, idle);
  const [problem, setProblem] = useState<string | null>(null);
  const ids = useId();
  useRefresh(state.status);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (usedIn && !window.confirm(`Replace this image in all ${usedIn} place(s) it is used? The website changes at once.`)) e.preventDefault();
      }}
    >
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <Field label="New file" hint="Replaces the image everywhere it is used, at once (published pages included). Best with the same proportions.">
        <FileInput id={`${ids}-file`} onProblem={setProblem} />
      </Field>
      {problem ? <p className="mt-0 text-[13px] font-semibold text-red-700">{problem}</p> : null}
      <button type="submit" className={secondaryButtonClass} disabled={pending || Boolean(problem)}>
        {pending ? "Replacing…" : "Replace image"}
      </button>
    </form>
  );
}

/** Delete (only offered when nothing uses the image). */
export function MediaDeleteButton({ id, filename }: { id: string; filename: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(deleteMediaAction, idle);
  useEffect(() => {
    if (state.status === "success") router.push("/admin/media");
  }, [state, router]);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Delete “${filename}”? This cannot be undone.`)) e.preventDefault();
      }}
    >
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="text-[14px] font-semibold text-red-700 hover:underline disabled:opacity-60" disabled={pending}>
        {pending ? "Deleting…" : "Delete image"}
      </button>
    </form>
  );
}
