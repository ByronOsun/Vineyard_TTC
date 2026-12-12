import "server-only";
import { logActivity } from "@/lib/cms/activity";
import { getDatabase } from "@/lib/db";
import { getSession, requestMeta } from "./dal";
import type { FormState } from "./form-state";
import { can, type Permission } from "./permissions";
import type { ValidSession } from "./service";

/**
 * Every action checks the session and the permission itself (never trusting the page that rendered the form).
 * Denied attempts are logged.
 */
export async function authorise(permission: Permission): Promise<{ ok: true; session: ValidSession } | { ok: false; state: FormState }> {
  const session = await getSession();
  if (!session) return { ok: false, state: { status: "error", message: "Your session has ended. Please sign in again." } };
  if (session.admin.mustChangePassword || !can(session.admin.role, permission)) {
    const { ipHash } = await requestMeta();
    await logActivity(getDatabase(), { actorId: session.admin.id, action: "access.denied", summary: `Denied: ${permission}`, ipHash });
    return { ok: false, state: { status: "error", message: "You do not have permission to do this." } };
  }
  return { ok: true, session };
}

