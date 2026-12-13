"use client";

import { useState } from "react";
import { PIN_MAX, PIN_MIN } from "@/lib/auth/pin";
import { inputClass } from "./ui";

/**
 * A PIN box: digits only (pasted spaces and hyphens are removed), hidden unless "Show" is pressed, with the number
 * keypad on phones. The PIN lives only in the box itself; it is cleared by the form after every attempt.
 */
export function PinInput({ name, label, autoFocus, describedBy, large }: { name: string; label: string; autoFocus?: boolean; describedBy?: string; large?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input
        className={`${inputClass} pr-16 ${large ? "py-3 text-center text-[22px] tracking-[0.3em]" : "tracking-[0.15em]"}`}
        type={shown ? "text" : "password"}
        name={name}
        aria-label={label}
        aria-describedby={describedBy}
        inputMode="numeric"
        pattern={`[0-9]{${PIN_MIN},${PIN_MAX}}`}
        title={`${PIN_MIN} to ${PIN_MAX} digits`}
        autoComplete="off"
        autoFocus={autoFocus}
        required
        onInput={(e) => {
          const box = e.currentTarget;
          const digits = box.value.replace(/[^0-9]/g, "").slice(0, PIN_MAX);
          if (digits !== box.value) box.value = digits;
        }}
      />
      <button
        type="button"
        className="absolute inset-y-0 right-0 rounded-r-lg px-3 text-[13px] font-semibold text-[#1d36b8] hover:underline focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#1ba9ca]"
        aria-label={shown ? "Hide PIN" : "Show PIN"}
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? "Hide" : "Show"}
      </button>
    </span>
  );
}
