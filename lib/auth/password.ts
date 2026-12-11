import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Password hashing with scrypt (Node's built-in, memory-hard KDF; OWASP-recommended parameters
 * N=2^17, r=8, p=1). Stored format: `scrypt$<log2 N>$<r>$<p>$<salt base64url>$<hash base64url>`.
 * Parameters are stored with each hash, so they can be raised later without breaking existing passwords.
 */

const KEY_LENGTH = 64;
export const DEFAULT_COST = { log2N: 17, r: 8, p: 1 };

function scrypt(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key))));
}

const options = (log2N: number, r: number, p: number): ScryptOptions => ({ N: 2 ** log2N, r, p, maxmem: 256 * 1024 * 1024 });

export async function hashPassword(password: string, cost = DEFAULT_COST): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, options(cost.log2N, cost.r, cost.p));
  return ["scrypt", cost.log2N, cost.r, cost.p, salt.toString("base64url"), hash.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [log2N, r, p] = parts.slice(1, 4).map(Number);
  if (![log2N, r, p].every(Number.isInteger) || log2N < 10 || log2N > 20) return false;
  const salt = Buffer.from(parts[4], "base64url");
  const expected = Buffer.from(parts[5], "base64url");
  const actual = await scrypt(password.normalize("NFKC"), salt, expected.length, options(log2N, r, p));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** A valid hash of a random password: verified against when the email is unknown, so timing does not reveal it. */
let dummy: Promise<string> | undefined;
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword(randomBytes(24).toString("hex"));
  return dummy;
}

/** Password rules for administrator accounts. Returns an error message, or null when acceptable. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < 12) return "Use at least 12 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  if (/^(.)\1+$/.test(password)) return "Do not repeat a single character.";
  if (email && password.toLowerCase().includes(email.toLowerCase().split("@")[0])) return "Do not include your email name in the password.";
  const common = ["password", "123456", "qwerty", "vineyard", "letmein", "admin"];
  if (common.some((w) => password.toLowerCase().includes(w)) && password.length < 16) return "Avoid common words, or make the password longer (16+ characters).";
  return null;
}
