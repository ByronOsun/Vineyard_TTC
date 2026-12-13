"use client";

import { useActionState } from "react";
import { changePinAction } from "@/lib/auth/actions";
import { idle } from "@/lib/auth/form-state";
import { PinInput } from "./PinInput";
import { buttonClass, Field, FormMessage, inputClass } from "./ui";

/** `hasPin` false: an account from before PIN sign-in sets its first PIN, confirming with its password. */
export function ChangePinForm({ hasPin }: { hasPin: boolean }) {
  const [state, action, pending] = useActionState(changePinAction, idle);
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  return (
    <form action={action} className="max-w-md">
      <FormMessage state={state} />
      {hasPin ? (
        <Field label="Current PIN">
          <PinInput name="current" label="Current PIN" />
        </Field>
      ) : (
        <Field label="Current password" hint="You have no PIN yet. Confirm with the password you used until now.">
          <input className={inputClass} type="password" name="current" required maxLength={128} autoComplete="current-password" />
        </Field>
      )}
      <Field label="New PIN" hint="8 to 12 digits. Avoid dates, sequences and repeated patterns.">
        <PinInput name="next" label="New PIN" />
      </Field>
      <Field label="Repeat the new PIN" error={errors.confirm}>
        <PinInput name="confirm" label="Repeat the new PIN" />
      </Field>
      <button type="submit" className={buttonClass} disabled={pending}>
        {pending ? "Saving…" : hasPin ? "Change PIN" : "Set PIN"}
      </button>
    </form>
  );
}
