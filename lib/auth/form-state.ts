/** State returned by admin form actions (shared with client components; no server code here). */
export type FormState =
  | { status: "idle" }
  | { status: "success"; message: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

export const idle: FormState = { status: "idle" };
