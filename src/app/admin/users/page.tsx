"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Spinner } from "@/components/ui";

type AdminUser = {
  id: number;
  username: string | null;
  firstName: string | null;
  email: string | null;
  status: string;
  statusReason: string | null;
  languageCode: string;
  referralCode: string;
  testBalancePoints: number;
  createdAt: string;
  roles: string[];
};

export default function AdminUsersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ items: AdminUser[] }>(`/admin?resource=users&limit=50${query ? `&q=${encodeURIComponent(query)}` : ""}`);
      setItems(res.items);
    } catch (e) {
      push(e instanceof Error ? e.message : "error", "error");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    if (user) void load();
    else setLoading(false);
  }, [user?.id, load]);

  const act = async (userId: number, action: string, reason?: string) => {
    setBusyId(userId);
    try {
      await api("/admin?resource=users", { method: "PATCH", body: JSON.stringify({ userId, action, reason }) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const setRoles = async (userId: number, roles: string[]) => {
    setBusyId(userId);
    try {
      await api("/admin?resource=users", { method: "PATCH", body: JSON.stringify({ userId, action: "set_roles", roles }) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("admin.users")}</h1>
      <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="@username / e-mail" />
        <Button type="submit">{t("common.search")}</Button>
      </form>

      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {[item.firstName].filter(Boolean).join(" ") || item.username || `#${item.id}`}
                    {item.email ? ` · ${item.email}` : ""}
                  </p>
                  <p className="text-[11px] text-muted">
                    {item.username ? `@${item.username} · ` : ""}
                    {new Date(item.createdAt).toLocaleDateString()} · {item.referralCode} · {item.testBalancePoints} pt
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {item.roles.map((role) => (
                    <Badge key={role} tone={role === "admin" ? "rejected" : role === "seller" ? "approved" : "pending"}>{role}</Badge>
                  ))}
                  <Badge tone={item.status}>{t(`status.${item.status}`)}</Badge>
                </div>
              </div>
              {item.statusReason && <p className="text-[11px] text-muted">{item.statusReason}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="danger" loading={busyId === item.id} onClick={() => void act(item.id, "block", "Нарушение правил")}>{t("admin.block")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === item.id} onClick={() => void act(item.id, "limit", "Ограничение функций")}>{t("admin.limit")}</Button>
                <Button size="sm" variant="outline" loading={busyId === item.id} onClick={() => void act(item.id, "unblock")}>{t("admin.unblock")}</Button>
                {item.roles.includes("seller") ? null : (
                  <Button size="sm" variant="accent2" loading={busyId === item.id} onClick={() => void setRoles(item.id, ["buyer", "seller"])}>+ seller</Button>
                )}
                {item.roles.includes("moderator") ? null : (
                  <Button size="sm" variant="outline" loading={busyId === item.id} onClick={() => void setRoles(item.id, ["buyer", "moderator"])}>+ moderator</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
