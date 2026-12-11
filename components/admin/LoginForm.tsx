"use client";

import { useActionState, useState } from "react";
import { loginAction } from "@/lib/auth/actions";
import { idle } from "@/lib/auth/form-state";
import { buttonClass, Field, FormMessage, inputClass } from "./ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, idle);
  // Kept in state so the address stays filled in after a failed attempt (the form resets after an action).
  const [email, setEmail] = useState("");
  return (
    <form action={action} noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <Field label="Email address">
        <input className={inputClass} type="email" name="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password">
        <input className={inputClass} type="password" name="password" autoComplete="current-password" required maxLength={128} />
      </Field>
      <button type="submit" className={`${buttonClass} w-full py-2.5`} disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
