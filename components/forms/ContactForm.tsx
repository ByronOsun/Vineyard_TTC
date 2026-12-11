"use client";

import { useActionState, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { sendContactMessage } from "@/lib/contact/actions";
import { SystemMessage } from "@/components/ui/SystemMessage";
import type { ContactContent } from "@/lib/cms/types";
import { contactFields, contactSchema, type ContactField } from "@/lib/contact/schema";
import { HONEYPOT_FIELD, initialContactState, type ContactFormState } from "@/lib/contact/form-state";

type Errors = Partial<Record<ContactField, string>>;

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "");

/**
 * Reconstruction of the original Joomla com_contact form: same fields, labels, required markers,
 * privacy-note checkbox, "Send Email" button, Joomla's validation messages and alert toast.
 * Validation runs in the browser first (like Joomla's form validator) and always again on the server.
 */
export function ContactForm({ token, initialKey, text }: { token: string; initialKey: string; text: ContactContent }) {
  // Wording from the CMS (labels and messages shown in the browser); validation itself runs on the server.
  const contactPage = text.page;
  const contactForm = text.form;
  const f = contactForm.fields;
  const m = contactForm.messages;
  const [state, action, pending] = useActionState<ContactFormState, FormData>(sendContactMessage, initialContactState);
  const [clientErrors, setClientErrors] = useState<Errors | null>(null);
  const [alert, setAlert] = useState<{ type: "danger" | "success"; lines: readonly string[]; id: number } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(initialKey);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();

  // React to each new answer from the server (adjusting state during render, as React recommends,
  // instead of in an effect). React 19 resets the form after the action; the echoed values below
  // repopulate it when there were errors, and leave it empty after a successful send.
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    setClientErrors(null);
    if (state.status === "success") {
      setIdempotencyKey(newKey()); // the next message is a new message
      setAlert((a) => ({ type: "success", lines: [state.message], id: (a?.id ?? 0) + 1 }));
    } else if (state.status !== "idle") {
      const lines = typeof state.message === "string" ? [state.message] : state.message;
      setAlert((a) => ({ type: "danger", lines, id: (a?.id ?? 0) + 1 }));
    }
  }

  const errors: Errors = clientErrors ?? (state.status === "invalid" || state.status === "error" ? state.fieldErrors ?? {} : {});
  const values = state.status === "invalid" || state.status === "error" ? state.values : undefined;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    if (pending) {
      e.preventDefault(); // no duplicate submissions while one is in flight
      return;
    }
    // The static fallback form has no server-issued key; create one now (before FormData is read).
    const keyInput = e.currentTarget.elements.namedItem("idempotencyKey");
    if (keyInput instanceof HTMLInputElement && !keyInput.value) {
      const k = newKey();
      keyInput.value = k;
      setIdempotencyKey(k);
    }
    const data = new FormData(e.currentTarget);
    const parsed = contactSchema.safeParse({
      name: data.get("name") ?? "",
      email: data.get("email") ?? "",
      subject: data.get("subject") ?? "",
      message: data.get("message") ?? "",
      consent: data.get("consent") ?? undefined,
    });
    if (!parsed.success) {
      e.preventDefault();
      const errs: Errors = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as ContactField;
        if (contactFields.includes(k) && !errs[k]) errs[k] = issue.message;
      }
      setClientErrors(errs);
      setAlert((a) => ({ type: "danger", lines: m.formInvalid, id: (a?.id ?? 0) + 1 }));
      const first = contactFields.find((k) => errs[k]);
      if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    }
  }

  const id = (k: string) => `${uid}-${k}`;

  return (
    <>
      <form ref={formRef} action={action} onSubmit={onSubmit} noValidate aria-busy={pending} className="relative">
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-2 w-full pb-[10px] text-[calc(1.275rem+0.3vw)] leading-[1.56] xl:text-[1.5rem]">{contactPage.formLegend}</legend>
          <div className="mb-4">
            <span>
              <strong>*</strong> {contactPage.requiredNote}
            </span>
          </div>

          <Field id={id("name")} name="name" label={f.name.label} error={errors.name}>
            <input
              id={id("name")}
              name="name"
              type="text"
              defaultValue={values?.name ?? ""}
              maxLength={f.name.maxLength}
              size={30}
              required
              autoComplete="name"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? `${id("name")}-msg` : undefined}
              className={inputClass(Boolean(errors.name))}
            />
          </Field>
          <Field id={id("email")} name="email" label={f.email.label} error={errors.email}>
            <input
              id={id("email")}
              name="email"
              type="email"
              inputMode="email"
              defaultValue={values?.email ?? ""}
              maxLength={f.email.maxLength}
              size={30}
              required
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? `${id("email")}-msg` : undefined}
              className={inputClass(Boolean(errors.email))}
            />
          </Field>
          <Field id={id("subject")} name="subject" label={f.subject.label} error={errors.subject}>
            <input
              id={id("subject")}
              name="subject"
              type="text"
              defaultValue={values?.subject ?? ""}
              maxLength={f.subject.maxLength}
              size={60}
              required
              aria-invalid={Boolean(errors.subject)}
              aria-describedby={errors.subject ? `${id("subject")}-msg` : undefined}
              className={inputClass(Boolean(errors.subject))}
            />
          </Field>
          <Field id={id("message")} name="message" label={f.message.label} error={errors.message}>
            <textarea
              id={id("message")}
              name="message"
              cols={50}
              rows={10}
              defaultValue={values?.message ?? ""}
              maxLength={f.message.maxLength}
              required
              aria-invalid={Boolean(errors.message)}
              aria-describedby={errors.message ? `${id("message")}-msg` : undefined}
              className={inputClass(Boolean(errors.message))}
            />
          </Field>
        </fieldset>

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <div className="mb-4">
            <span id={`${id("consent")}-lbl`} className={`inline-block ${errors.consent ? "text-danger" : ""}`}>
              {contactForm.consent.legend}
              <span aria-hidden="true">&nbsp;*</span>
            </span>
            {errors.consent ? (
              <span id={`${id("consent")}-msg`} className="mt-1 block text-[0.875em] text-danger">
                {errors.consent}
              </span>
            ) : null}
            <fieldset className="m-0 border-0 p-0" aria-labelledby={`${id("consent")}-lbl`} aria-describedby={errors.consent ? `${id("consent")}-msg` : undefined}>
              <div className="mr-4 mb-[0.125rem] inline-block min-h-6 pl-[1.5em]">
                <input
                  id={id("consent")}
                  type="checkbox"
                  name="consent"
                  defaultChecked={values?.consent ?? false}
                  required
                  aria-invalid={Boolean(errors.consent)}
                  className={`float-left -ml-[1.5em] mt-[0.25em] h-[1em] w-[1em] rounded-[0.25em] border ${errors.consent ? "border-danger" : "border-[#dee2e6]"}`}
                />
                <label htmlFor={id("consent")} className={errors.consent ? "text-danger" : ""}>
                  {contactForm.consent.label}
                </label>
              </div>
            </fieldset>
          </div>
        </fieldset>

        {/* Spam protection (invisible to people): honeypot, signed form token, idempotency key. */}
        <div aria-hidden="true" className="absolute left-[-10000px] h-px w-px overflow-hidden">
          <label>
            Leave this field empty
            <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

        <div className="mb-4">
          <button
            type="submit"
            disabled={pending}
            className="inline-block rounded-[0.375rem] border border-primary bg-primary px-3 py-1.5 text-base leading-normal text-white transition-colors hover:border-primary-hover hover:bg-primary-hover disabled:opacity-65"
          >
            {pending ? m.sending : contactForm.submit}
          </button>
        </div>
      </form>
      {alert ? <SystemMessage type={alert.type} lines={alert.lines} id={alert.id} /> : null}
    </>
  );
}

function inputClass(invalid: boolean) {
  return `block w-full rounded-[0.375rem] border bg-white px-3 py-1.5 text-base leading-normal text-[#212529] outline-none transition-[border-color,box-shadow] focus:shadow-[0_0_0_0.25rem_rgba(13,110,253,0.25)] ${
    invalid ? "border-danger focus:border-danger" : "border-[#ced4da] focus:border-[#86b7fe]"
  }`;
}

function Field({ id, name, label, error, children }: { id: string; name: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="mb-4" data-field={name}>
      <label htmlFor={id} className={`inline-block ${error ? "text-danger" : ""}`}>
        {label}
        <span aria-hidden="true">&nbsp;*</span>
      </label>
      {error ? (
        <span id={`${id}-msg`} className="mt-1 mb-1 block text-[0.875em] text-danger">
          {error}
        </span>
      ) : null}
      {children}
    </div>
  );
}
