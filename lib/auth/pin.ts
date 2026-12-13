/**
 * Rules for administrators' sign-in PINs. A PIN is the only thing typed at sign-in, so it must be hard to guess:
 * 8–12 digits, and not a date, a sequence or a repeated pattern (people's usual choices, which an attacker tries
 * first). PINs are stored only as salted scrypt hashes (lib/auth/password.ts).
 */
export const PIN_MIN = 8;
export const PIN_MAX = 12;

export const PIN_LENGTH_MESSAGE = `Use ${PIN_MIN} to ${PIN_MAX} digits.`;
/** Also the answer when a PIN is already in use, so that nobody learns a colleague's PIN from it. */
export const PIN_UNSUITABLE_MESSAGE = "Choose a less predictable PIN: avoid dates, sequences and repeated patterns.";

/** What was typed or pasted, without spaces or hyphens. */
export const normalisePin = (value: unknown) => (typeof value === "string" ? value.slice(0, 64).replace(/[\s-]/g, "") : "");

export const isPinShaped = (pin: string) => new RegExp(`^[0-9]{${PIN_MIN},${PIN_MAX}}$`).test(pin);

function isDate(pin: string) {
  if (pin.length !== 8) return false;
  const n = (from: number, to: number) => Number(pin.slice(from, to));
  const valid = (y: number, m: number, d: number) => y >= 1900 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
  return valid(n(4, 8), n(2, 4), n(0, 2)) || valid(n(4, 8), n(0, 2), n(2, 4)) || valid(n(0, 4), n(4, 6), n(6, 8));
}

/** An error message, or null when the PIN is acceptable. */
export function pinProblem(pin: string): string | null {
  if (!isPinShaped(pin)) return PIN_LENGTH_MESSAGE;
  const digits = [...pin].map(Number);
  const steps = new Set(digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10));
  const predictable =
    steps.size === 1 || // 11111111, 12345678, 87654321, 13579135
    /^(\d{2,6})\1+$/.test(pin) || // 12121212, 48204820
    new Set(digits).size < 4 ||
    isDate(pin);
  return predictable ? PIN_UNSUITABLE_MESSAGE : null;
}
