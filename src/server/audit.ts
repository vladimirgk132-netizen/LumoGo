import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { config } from "@/server/config";

export type AuditInput = {
  actorId?: number | null;
  actorName?: string | null;
  action: string;
  objectType: string;
  objectId?: string | number | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  context?: Record<string, unknown>;
};

/**
 * Appends a hash-chained audit record: each entry hashes the previous hash,
 * so silent history tampering is detectable by `verifyAuditChain()`.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    const [previous] = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(1);
    const payload = JSON.stringify({
      actorId: input.actorId ?? null,
      action: input.action,
      objectType: input.objectType,
      objectId: String(input.objectId ?? ""),
      before: input.before ?? null,
      after: input.after ?? null,
      context: input.context ?? {},
      t: Date.now(),
      prev: previous?.hash ?? "",
    });
    const hash = crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("hex");
    await db.insert(auditLogs).values({
      actorId: input.actorId ?? null,
      actorName: input.actorName ?? null,
      action: input.action,
      objectType: input.objectType,
      objectId: input.objectId != null ? String(input.objectId) : null,
      before: input.before ?? null,
      after: input.after ?? null,
      context: input.context ?? {},
      hash,
    });
  } catch (error) {
    console.error("[audit] failed to persist audit entry", error);
  }
}

export async function verifyAuditChain(limit = 200): Promise<{ ok: boolean; checked: number; brokenAt: number | null }> {
  const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(limit);
  const ordered = [...rows].reverse();
  for (let i = 1; i < ordered.length; i += 1) {
    const prev = ordered[i - 1];
    const row = ordered[i];
    const payload = JSON.stringify({
      actorId: row.actorId,
      action: row.action,
      objectType: row.objectType,
      objectId: row.objectId ?? "",
      before: row.before ?? null,
      after: row.after ?? null,
      context: row.context ?? {},
      t: row.createdAt.getTime(),
      prev: prev.hash ?? "",
    });
    const expected = crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("hex");
    if (expected !== row.hash) return { ok: false, checked: ordered.length, brokenAt: row.id };
  }
  return { ok: true, checked: ordered.length, brokenAt: null };
}

export async function auditById(id: number) {
  const [row] = await db.select().from(auditLogs).where(eq(auditLogs.id, id)).limit(1);
  return row ?? null;
}
