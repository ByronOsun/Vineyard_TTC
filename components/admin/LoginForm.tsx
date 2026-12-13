"use client";

import { useActionState } from "react";
import { loginAction } from "@/lib/auth/actions";
import { idle } from "@/lib/auth/form-state";
import { PinInput } from "./PinInput";
import { buttonClass, FormMessage } from "./ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, idle);
  return (
    <form action={action} noValidate>
      <p id="pin-prompt" className="mt-0 mb-3 text-center text-[15px] text-slate-600">
        Enter your PIN
      </p>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <div className="mb-4">
        <PinInput name="pin" label="PIN" describedBy="pin-prompt" autoFocus large />
      </div>
      <button type="submit" className={`${buttonClass} w-full py-2.5`} disabled={pending}>
        {pending ? "Checking…" : "Login"}
      </button>
    </form>
  );
}
