import { describe, expect, it } from "vitest";
import { safeAdminPath } from "@/lib/auth/cookie";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { normalisePin, PIN_LENGTH_MESSAGE, PIN_UNSUITABLE_MESSAGE, pinProblem } from "@/lib/auth/pin";
import { assertCan, can, ForbiddenError, permissions, roleLabels, roles } from "@/lib/auth/permissions";
import { hashIp } from "@/lib/auth/secret";
import { assertNoSecrets } from "@/lib/cms/activity";
import { adminNav } from "@/lib/admin/nav";

const FAST = { log2N: 12, r: 8, p: 1 };

describe("password hashing (scrypt)", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple", FAST);
    expect(hash).toMatch(/^scrypt\$12\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("correct horse battery stapler", hash)).toBe(false);
  });
  it("salts every hash (same password, different hashes)", async () => {
    expect(await hashPassword("same password here", FAST)).not.toBe(await hashPassword("same password here", FAST));
  });
  it("uses OWASP-strength parameters by default (N=2^17, r=8, p=1)", async () => {
    expect(await hashPassword("a long enough password")).toMatch(/^scrypt\$17\$8\$1\$/);
  });
  it("rejects malformed or tampered hashes instead of throwing", async () => {
    expect(await verifyPassword("x", "plain-text")).toBe(false);
    expect(await verifyPassword("x", "scrypt$30$8$1$AAAA$BBBB")).toBe(false);
    const hash = await hashPassword("tamper test password", FAST);
    expect(await verifyPassword("tamper test password", hash.slice(0, -4) + "AAAA")).toBe(false);
  });
  it("hashes PINs the same way: salted, slow, never the PIN itself", async () => {
    const [a, b] = [await hashPassword("48205913", FAST), await hashPassword("48205913", FAST)];
    expect(a).not.toBe(b);
    expect(a).not.toContain("48205913");
    expect(await verifyPassword("48205913", a)).toBe(true);
    expect(await verifyPassword("48205914", a)).toBe(false);
  });
});

describe("PIN rules", () => {
  it("requires 8 to 12 digits and nothing else", () => {
    for (const bad of ["", "4820591", "4820591374628", "4820591a", "٤٨٢٠٥٩١٣", "4820 5913"]) expect(pinProblem(bad), bad).toBe(PIN_LENGTH_MESSAGE);
    for (const good of ["48205913", "7302958146", "482059137462"]) expect(pinProblem(good), good).toBeNull();
  });
  it("refuses dates, sequences and repeated patterns", () => {
    for (const bad of ["12345678", "87654321", "01234567", "00000000", "12121212", "48204820", "123123123", "11223311", "14021985", "02141985", "19850214", "25122026"]) expect(pinProblem(bad), bad).toBe(PIN_UNSUITABLE_MESSAGE);
  });
  it("accepts a pasted PIN with spaces or hyphens", () => {
    expect(normalisePin(" 4820-5913 ")).toBe("48205913");
    expect(normalisePin(null)).toBe("");
  });
});

describe("access (one role: Administrator)", () => {
  it("has exactly one role, labelled Administrator, with every permission", () => {
    expect(roles).toEqual(["admin"]);
    expect(roleLabels.admin).toBe("Administrator");
    for (const p of permissions) expect(can("admin", p), p).toBe(true);
  });
  it("refuses anything that is not a known role", () => {
    expect(can("editor" as never, "content.edit")).toBe(false);
    expect(() => assertCan("super_admin" as never, "admins.manage")).toThrow(ForbiddenError);
  });
  it("shows every finished sidebar section to an administrator", () => {
    const visible = adminNav.filter((i) => i.ready && can("admin", i.permission)).map((i) => i.label);
    expect(visible).toEqual(adminNav.filter((i) => i.ready).map((i) => i.label));
    expect(visible).toContain("Administrators");
  });
});

describe("request safety helpers", () => {
  it("only allows admin paths as the post-login destination (no open redirects)", () => {
    expect(safeAdminPath("/admin/users")).toBe("/admin/users");
    for (const bad of ["https://evil.example", "//evil.example", "/admin/../../x", "/about", "/admin/login", "javascript:alert(1)", undefined])
      expect(safeAdminPath(bad), String(bad)).toBe("/admin/dashboard");
  });
  it("never stores raw IP addresses", () => {
    const h = hashIp("203.0.113.7");
    expect(h).not.toContain("203.0.113.7");
    expect(h).toBe(hashIp("203.0.113.7"));
    expect(h).not.toBe(hashIp("203.0.113.8"));
  });
  it("refuses activity summaries that look like secrets", () => {
    expect(() => assertNoSecrets("password: hunter2")).toThrow();
    expect(() => assertNoSecrets("api_key=abc")).toThrow();
    expect(() => assertNoSecrets("PIN: 48205913")).toThrow();
    expect(() => assertNoSecrets("Jane changed their password")).not.toThrow();
  });
});
