import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { contactForm } from "@/lib/content/contact";
import type { Mailer } from "@/lib/contact/mailer";
import { RateLimiter } from "@/lib/contact/rate-limit";
import { contactSchema } from "@/lib/contact/schema";
import { issueFormToken, MAX_TOKEN_AGE_MS, MIN_FILL_MS, verifyFormToken } from "@/lib/contact/spam";
import { submitContact } from "@/lib/contact/submit";

const m = contactForm.messages;
const T0 = 1_800_000_000_000;

function form(overrides: Record<string, string | undefined> = {}) {
  const base: Record<string, string | undefined> = {
    name: "Jane Doe",
    email: "jane@example.com",
    subject: "Booking",
    message: "Hello,\nI would like a session.",
    consent: "on",
    website: "",
    token: issueFormToken(T0),
    idempotencyKey: randomUUID(),
    ...overrides,
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(base)) if (v !== undefined) fd.set(k, v);
  return fd;
}

function deps(mailer?: Mailer, limiter = new RateLimiter(5, 3_600_000)) {
  const send = vi.fn<Mailer>(mailer ?? (async () => ({ ok: true, id: "msg_1" })));
  return { send, deps: { mailer: send, limiter, clientKey: "1.2.3.4", now: T0 + 10_000, log: () => {} } };
}

describe("contact schema", () => {
  it("accepts a valid submission and strips header-injection characters", () => {
    const r = contactSchema.safeParse({ name: "A\r\nBcc: x@y.z", email: " a@b.co ", subject: "S\nT", message: "L1\r\nL2", consent: "on" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.name).not.toMatch(/[\r\n]/);
      expect(r.data.subject).not.toMatch(/[\r\n]/);
      expect(r.data.email).toBe("a@b.co");
      expect(r.data.message).toBe("L1\nL2");
    }
  });
  it("uses the original Joomla messages", () => {
    const r = contactSchema.safeParse({ name: "", email: "nope", subject: " ", message: "", consent: undefined });
    expect(r.success).toBe(false);
    const msgs = Object.fromEntries(r.error!.issues.map((i) => [i.path[0], i.message]));
    expect(msgs).toMatchObject({ name: m.required, email: m.invalid, subject: m.required, message: m.required, consent: m.consentRequired });
  });
  it("enforces maximum lengths", () => {
    const r = contactSchema.safeParse({ name: "x".repeat(101), email: "a@b.co", subject: "s", message: "m", consent: "on" });
    expect(r.success).toBe(false);
  });
});

describe("form token", () => {
  it("accepts a token after the minimum fill time and before expiry", () => {
    expect(verifyFormToken(issueFormToken(T0), T0 + MIN_FILL_MS)).toEqual({ ok: true });
  });
  it("rejects too-fast, expired, forged and missing tokens", () => {
    const t = issueFormToken(T0);
    expect(verifyFormToken(t, T0 + 500)).toEqual({ ok: false, reason: "too-fast" });
    expect(verifyFormToken(t, T0 + MAX_TOKEN_AGE_MS + 1)).toEqual({ ok: false, reason: "expired" });
    expect(verifyFormToken(`${T0 - 60_000}.${t.split(".")[1]}`, T0)).toEqual({ ok: false, reason: "forged" });
    expect(verifyFormToken("", T0)).toEqual({ ok: false, reason: "missing" });
    expect(verifyFormToken(null, T0)).toEqual({ ok: false, reason: "missing" });
  });
  it("fails safely instead of throwing when CONTACT_FORM_SECRET is missing in production", () => {
    const t = issueFormToken(T0);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONTACT_FORM_SECRET", "");
    try {
      expect(() => issueFormToken(T0)).toThrow(/CONTACT_FORM_SECRET/);
      expect(verifyFormToken(t, T0 + MIN_FILL_MS)).toEqual({ ok: false, reason: "unconfigured" });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("rate limiter", () => {
  it("allows the limit per window, then blocks, then recovers", () => {
    const l = new RateLimiter(2, 1000);
    expect(l.allow("a", 0)).toBe(true);
    expect(l.allow("a", 1)).toBe(true);
    expect(l.allow("a", 2)).toBe(false);
    expect(l.allow("b", 2)).toBe(true);
    expect(l.allow("a", 1001)).toBe(true);
  });
});

describe("submitContact", () => {
  it("sends a valid message exactly once and reports success", async () => {
    const { send, deps: d } = deps();
    const r = await submitContact(form(), d);
    expect(r).toEqual({ status: "success", message: m.success });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ name: "Jane Doe", email: "jane@example.com", subject: "Booking" });
  });

  it("does not resend a duplicate submission with the same idempotency key", async () => {
    const { send, deps: d } = deps();
    const key = randomUUID();
    await submitContact(form({ idempotencyKey: key }), d);
    const again = await submitContact(form({ idempotencyKey: key }), d);
    expect(again.status).toBe("success");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("returns field errors and echoes values for invalid input, without sending", async () => {
    const { send, deps: d } = deps();
    const r = await submitContact(form({ email: "not-an-email", consent: undefined }), d);
    expect(r.status).toBe("invalid");
    if (r.status === "invalid") {
      expect(r.fieldErrors).toMatchObject({ email: m.invalid, consent: m.consentRequired });
      expect(r.values.name).toBe("Jane Doe");
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("silently drops honeypot submissions", async () => {
    const { send, deps: d } = deps();
    const r = await submitContact(form({ website: "http://spam.example" }), d);
    expect(r.status).toBe("success");
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects submissions made too quickly or without a token", async () => {
    const { send, deps: d } = deps();
    expect(await submitContact(form({ token: issueFormToken(d.now - 1000) }), d)).toMatchObject({ status: "error", message: m.tooFast });
    expect(await submitContact(form({ token: undefined }), d)).toMatchObject({ status: "error", message: m.failure });
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a missing or malformed idempotency key", async () => {
    const { send, deps: d } = deps();
    expect((await submitContact(form({ idempotencyKey: "abc" }), d)).status).toBe("error");
    expect(send).not.toHaveBeenCalled();
  });

  it("rate-limits repeated submissions from one client", async () => {
    const { send, deps: d } = deps(undefined, new RateLimiter(2, 3_600_000));
    await submitContact(form(), d);
    await submitContact(form(), d);
    const third = await submitContact(form(), d);
    expect(third).toMatchObject({ status: "error", message: m.rateLimited });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("reports failure (never success) when the provider rejects or is not configured", async () => {
    const { deps: d } = deps(async () => ({ ok: false, error: "domain not verified" }));
    const key = randomUUID();
    expect(await submitContact(form({ idempotencyKey: key }), d)).toMatchObject({ status: "error", message: m.failure });
    // a failed key is not remembered as delivered: a retry is sent again
    const { send, deps: d2 } = deps();
    expect((await submitContact(form({ idempotencyKey: key }), d2)).status).toBe("success");
    expect(send).toHaveBeenCalledTimes(1);
  });
});
