"use client";

import { useActionState } from "react";
import { createAdminAction, resetPinAction, updateAdminAction } from "@/lib/auth/actions";
import { idle } from "@/lib/auth/form-state";
import { PinInput } from "./PinInput";
import { buttonClass, Field, FormMessage, inputClass, secondaryButtonClass } from "./ui";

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
        <Field label="Temporary PIN" hint="8 to 12 digits, not a date or sequence. Share it securely; they must change it at first sign-in.">
          <PinInput name="pin" label="Temporary PIN" />
        </Field>
      </div>
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? "Creating…" : "Create administrator"}
      </button>
    </form>
  );
}

export function EditAdminForm({ admin, isSelf }: { admin: { id: string; name: string; isActive: boolean }; isSelf: boolean }) {
  const [state, action, pending] = useActionState(updateAdminAction, idle);
  const [resetState, resetAction, resetting] = useActionState(resetPinAction, idle);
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
        <label className="mb-4 flex items-center gap-2 text-[14px]">
          <input type="checkbox" name="isActive" defaultChecked={admin.isActive} disabled={isSelf} />
          Active (may sign in)
          {isSelf ? <input type="hidden" name="isActive" value="on" /> : null}
        </label>
        <button type="submit" className={secondaryButtonClass} disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </button>
      </form>
      {isSelf ? (
        <p className="m-0 text-[14px] text-slate-600">
          Change your own PIN under <a href="/admin/account">My account</a>.
        </p>
      ) : (
        <form
          action={resetAction}
          onSubmit={(e) => {
            if (!window.confirm(`Set a temporary PIN for ${admin.name}? They will be signed out everywhere.`)) e.preventDefault();
          }}
        >
          <FormMessage state={resetState} />
          <input type="hidden" name="id" value={admin.id} />
          <Field label="New temporary PIN" hint="8 to 12 digits. They must change it at next sign-in.">
            <PinInput name="pin" label="New temporary PIN" />
          </Field>
          <button type="submit" className={secondaryButtonClass} disabled={resetting}>
            {resetting ? "Setting…" : "Set temporary PIN"}
          </button>
        </form>
      )}
    </div>
  );
}
