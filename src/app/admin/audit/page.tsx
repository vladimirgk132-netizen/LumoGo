"use client";

import { useEffect, useState } from "react";
import { api, useAuth, useI18n } from "@/components/providers";
import { Badge, Card, EmptyState, Spinner, StatCard } from "@/components/ui";

type AuditRow = {
  id: number;
  actorId: number | null;
  actorName: string | null;
  action: string;
  objectType: string;
  objectId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  context: Record<string, unknown>;
  hash: string | null;
  createdAt: string;
};

export default function AdminAuditPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [items, setItems] = useState<AuditRow[]>([]);
  const [integrity, setIntegrity] = useState<{ ok: boolean; checked: number; brokenAt: number | null } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return setLoading(false);
    api<{ items: AuditRow[]; integrity: { ok: boolean; checked: number; brokenAt: number | null } }>("/admin?resource=audit&limit=80")
      .then((res) => {
        setItems(res.items);
        setIntegrity(res.integrity);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("admin.audit")}</h1>
      {integrity && (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Chain" value={integrity.ok ? "valid" : "broken"} tone={integrity.ok ? "accent" : "accent2"} />
          <StatCard label="Entries" value={integrity.checked} />
          <StatCard label="Broken at" value={integrity.brokenAt ?? "—"} />
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-2">
          {items.map((row) => (
            <Card key={row.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  #{row.id} · {row.action} · {row.objectType} {row.objectId ? `#${row.objectId}` : ""}
                </p>
                <div className="flex items-center gap-2">
                  <Badge tone="pending">{row.actorName ?? (row.actorId ? `user#${row.actorId}` : "system")}</Badge>
                  <span className="text-[10px] text-muted">{new Date(row.createdAt).toLocaleString()}</span>
                </div>
              </div>
              {row.after && <p className="text-[11px] text-accent">after: {JSON.stringify(row.after).slice(0, 200)}</p>}
              {row.before && <p className="text-[11px] text-muted">before: {JSON.stringify(row.before).slice(0, 200)}</p>}
              <p className="text-[10px] text-muted">hash: {row.hash?.slice(0, 24)}…</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
