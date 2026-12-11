"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/lib/auth/actions";
import { idle } from "@/lib/auth/form-state";
import { buttonClass, Field, FormMessage, inputClass } from "./ui";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, idle);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  return (
    <form action={action} className="max-w-md">
      <FormMessage state={state} />
      <Field label="Current password">
        <input className={inputClass} type="password" name="current" required autoComplete="current-password" />
      </Field>
      <Field label="New password" hint="At least 12 characters. A short sentence is easy to remember and hard to guess.">
        <input className={inputClass} type="password" name="next" required minLength={12} maxLength={128} autoComplete="new-password" />
      </Field>
      <Field label="Repeat the new password" error={errors.confirm}>
        <input className={inputClass} type="password" name="confirm" required autoComplete="new-password" />
      </Field>
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}
