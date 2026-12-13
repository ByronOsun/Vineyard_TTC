import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildEmail, ENQUIRY_SUBJECT, resendMailer } from "@/lib/contact/mailer";
import { mailConfig } from "@/lib/email/resend";
import { resendOrderMailer } from "@/lib/orders/mailer";
import { site } from "@/lib/site";

/** Notification emails. Resend is always mocked: nothing is sent. */
type Sent = { from: string; to: string; replyTo: string; subject: string; text: string; html?: string };
const resend = vi.hoisted(() => ({ keys: [] as string[], send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resend.send };
    constructor(key: string) {
      resend.keys.push(key);
    }
  },
}));

const KEY = "re_test_FAKE0123456789";
const ENV = { RESEND_API_KEY: KEY, RESEND_FROM_EMAIL: "Vineyard TTC <website@example.com>", CONTACT_TO_EMAIL: "owner@example.org" };
const input = { name: "Jane Doe", email: "jane@example.com", subject: "Booking", message: "Hello,\nI would like a session.", consent: "on" as const };
const at = new Date("2026-12-13T11:05:00Z");

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  resend.keys.length = 0;
  resend.send.mockReset().mockResolvedValue({ data: { id: "re_1" }, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("sending an enquiry", () => {
  it("uses the configured key, sender and recipient, replies to the visitor, and returns Resend's id", async () => {
    expect(await resendMailer(input, "key-1", { receivedAt: at })).toEqual({ ok: true, id: "re_1" });
    expect(resend.keys).toEqual([KEY]);
    const [email, options] = resend.send.mock.calls[0] as [Sent, unknown];
    expect(email).toMatchObject({ from: ENV.RESEND_FROM_EMAIL, to: ENV.CONTACT_TO_EMAIL, replyTo: "jane@example.com", subject: "New Website Enquiry — Vineyard TTC" });
    expect(email.text).toContain("I would like a session.");
    expect(email.html).toContain("I would like a session.");
    expect(options).toEqual({ idempotencyKey: "contact-form/key-1" });
  });

  it("reports a Resend refusal or network error without the API key", async () => {
    resend.send.mockResolvedValueOnce({ data: null, error: { name: "invalid_api_key", message: `API key ${KEY} is invalid` } });
    expect(await resendMailer(input, "k")).toEqual({ ok: false, error: "invalid_api_key: API key [redacted] is invalid" });
    resend.send.mockRejectedValueOnce(new Error(`fetch failed ${KEY}`));
    expect(await resendMailer(input, "k")).toEqual({ ok: false, error: "fetch failed [redacted]" });
  });

  it("sends book orders through the same configuration", async () => {
    await resendOrderMailer({ slug: "x", format: "ebook", quantity: 1, name: "A", email: "a@example.com", phone: "0700", address: "", notes: "" }, "k2");
    expect(resend.send.mock.calls[0]).toMatchObject([{ from: ENV.RESEND_FROM_EMAIL, to: ENV.CONTACT_TO_EMAIL, replyTo: "a@example.com" }, { idempotencyKey: "book-order/k2" }]);
  });
});

describe("configuration", () => {
  it("sends nothing when any setting is missing, and has no default recipient", async () => {
    for (const name of Object.keys(ENV)) {
      vi.stubEnv(name, " ");
      expect(await resendMailer(input, "k")).toEqual({ ok: false, error: `Email is not configured: ${name} not set.`, notConfigured: true });
      vi.stubEnv(name, ENV[name as keyof typeof ENV]);
    }
    expect(resend.send).not.toHaveBeenCalled();
  });

  it("refuses malformed settings, naming the variable but not its value", () => {
    for (const [name, bad] of [["RESEND_FROM_EMAIL", "Vineyard TTC"], ["RESEND_FROM_EMAIL", '"Vineyard <a@example.com>"'], ["CONTACT_TO_EMAIL", "not-an-address"], ["CONTACT_TO_EMAIL", "a@example.org, b@example.org"], ["RESEND_API_KEY", "re_a b"]])
      expect(mailConfig({ ...ENV, [name]: bad }), bad).toEqual({ ok: false, error: `Email is not configured: ${name} not valid.` });
    expect(mailConfig({ ...ENV, RESEND_FROM_EMAIL: "website@example.com" })).toMatchObject({ ok: true, from: "website@example.com" });
  });
});

describe("the enquiry email", () => {
  it("has the name, address, subject, message, time, logo and origin, in HTML and in plain text", () => {
    const e = buildEmail(input, at);
    expect(e.subject).toBe(ENQUIRY_SUBJECT);
    for (const body of [e.text, e.html])
      for (const part of ["Jane Doe", "jane@example.com", "Booking", "13 December 2026", "14:05", "East Africa Time", "Vineyard TTC website", `${site.url}/contact`]) expect(body, part).toContain(part);
    expect(e.html).toContain("Hello,<br>I would like a session.");
    expect(e.html).toContain(`${site.url}/images/branding/vineyard-logo.png`);
    expect(e.html).toContain('name="viewport"');
  });

  it("shows anything a visitor types as text, never as HTML", () => {
    const evil = `<script>alert(1)</script><img src=x onerror="a()">'"&`;
    const { html, subject } = buildEmail({ ...input, name: evil, subject: evil, message: evil, email: `"><b>x@example.com` }, at);
    expect(html).not.toMatch(/<script|<img src=x|<b>|onerror="/);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect((html.match(/<img /g) ?? []).length).toBe(1); // only the logo
    expect(subject).toBe(ENQUIRY_SUBJECT); // fixed: nothing typed reaches the header
  });
});
