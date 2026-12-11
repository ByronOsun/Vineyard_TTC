"use client";

import { useActionState } from "react";
import { createAdminAction, resetPasswordAction, updateAdminAction } from "@/lib/auth/actions";
import { idle } from "@/lib/auth/form-state";
import { roleLabels, roles, type Role } from "@/lib/auth/permissions";
import { buttonClass, Field, FormMessage, inputClass, secondaryButtonClass } from "./ui";

const roleOptions = roles.map((r) => (
  <option key={r} value={r}>
    {roleLabels[r]}
  </option>
));

export function CreateAdminForm() {
  const [state, action, pending] = useActionState(createAdminAction, idle);
  return (
    <form action={action}>
      <FormMessage state={state} />
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Name">
          <input className={inputClass} name="name" required autoComplete="off" />
        </Field>
        <Field label="Email address">
          <input className={inputClass} type="email" name="email" required autoComplete="off" />
        </Field>
        <Field label="Role">
          <select className={inputClass} name="role" defaultValue="editor">
            {roleOptions}
          </select>
        </Field>
        <Field label="Temporary password" hint="At least 12 characters. Share it securely; they must change it at first sign-in.">
          <input className={inputClass} type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" />
        </Field>
      </div>
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? "Creating…" : "Create administrator"}
      </button>
    </form>
  );
}

export function EditAdminForm({ admin, isSelf }: { admin: { id: string; name: string; role: Role; isActive: boolean }; isSelf: boolean }) {
  const [state, action, pending] = useActionState(updateAdminAction, idle);
  const [resetState, resetAction, resetting] = useActionState(resetPasswordAction, idle);
  return (
    <div className="grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
      <form
        action={action}
        onSubmit={(e) => {
          const active = (e.currentTarget.elements.namedItem("isActive") as HTMLInputElement).checked;
          if (admin.isActive && !active && !window.confirm(`Deactivate ${admin.name}? They will be signed out and cannot sign in.`)) e.preventDefault();
        }}
      >
        <FormMessage state={state} />
        <input type="hidden" name="id" value={admin.id} />
        <Field label="Name">
          <input className={inputClass} name="name" defaultValue={admin.name} required />
        </Field>
        <Field label="Role" hint={isSelf ? "You cannot change your own role." : undefined}>
          <select className={inputClass} name="role" defaultValue={admin.role} disabled={isSelf}>
            {roleOptions}
          </select>
          {isSelf ? <input type="hidden" name="role" value={admin.role} /> : null}
        </Field>
        <label className="mb-4 flex items-center gap-2 text-[14px]">
          <input type="checkbox" name="isActive" defaultChecked={admin.isActive} disabled={isSelf} />
          Active (may sign in)
          {isSelf ? <input type="hidden" name="isActive" value="on" /> : null}
        </label>
        <button type="submit" className={secondaryButtonClass} disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </button>
      </form>
      <form
        action={resetAction}
        onSubmit={(e) => {
          if (!window.confirm(`Set a temporary password for ${admin.name}? They will be signed out everywhere.`)) e.preventDefault();
        }}
      >
        <FormMessage state={resetState} />
        <input type="hidden" name="id" value={admin.id} />
        <Field label="New temporary password" hint="They must change it at next sign-in.">
          <input className={inputClass} type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" />
        </Field>
        <button type="submit" className={secondaryButtonClass} disabled={resetting}>
          {resetting ? "Setting…" : "Set temporary password"}
        </button>
      </form>
    </div>
  );
}
