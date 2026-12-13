import type { Database } from "@/lib/db/client";
import { activityLogs } from "@/lib/db/schema";

/**
 * Writes an audit entry. Summaries describe what happened in words; callers must never pass passwords,
 * tokens, keys or message bodies. `assertNoSecrets` guards against accidental leaks.
 */
export type ActivityInput = {
  actorId: string | null;
  action: string;
  summary: string;
  entityType?: string | null;
  entityId?: string | null;
  ipHash?: string | null;
};

const secretPattern = /(password|passwd|\bpin|token|secret|api[_-]?key|bearer)\s*[:=]/i;

export function assertNoSecrets(summary: string) {
  if (secretPattern.test(summary)) throw new Error("Activity log summaries must not contain secrets.");
}

export async function logActivity(db: Database, input: ActivityInput) {
  assertNoSecrets(input.summary);
  await db.insert(activityLogs).values({
    actorId: input.actorId,
    action: input.action,
    summary: input.summary.slice(0, 500),
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    ipHash: input.ipHash ?? null,
  });
}
