import { describe, expect, it } from "vitest";
import { safeAdminPath } from "@/lib/auth/cookie";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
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
  it("enforces the password rules", () => {
    expect(passwordProblem("short")).toMatch(/12 characters/);
    expect(passwordProblem("x".repeat(129))).toMatch(/128/);
    expect(passwordProblem("aaaaaaaaaaaaaa")).toMatch(/repeat/);
    expect(passwordProblem("janedoe-is-great-1", "janedoe@example.com")).toMatch(/email/);
    expect(passwordProblem("password12345")).toMatch(/common/);
    expect(passwordProblem("river stones sing at dawn")).toBeNull();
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
    expect(() => assertNoSecrets("Jane changed their password")).not.toThrow();
  });
});
