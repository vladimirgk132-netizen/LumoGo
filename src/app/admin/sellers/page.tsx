"use client";

import { useCallback, useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Rating, Spinner } from "@/components/ui";

type AdminSeller = {
  id: number;
  displayName: string;
  slug: string;
  status: string;
  statusReason: string | null;
  about: string | null;
  ratingAvg: string;
  ratingCount: number;
  salesCount: number;
  commissionOverride: string | null;
  createdAt: string;
  username: string | null;
};

export default function AdminSellersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<AdminSeller[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [commission, setCommission] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ items: AdminSeller[] }>("/admin?resource=sellers&limit=50");
      setItems(res.items);
    } catch (e) {
      push(e instanceof Error ? e.message : "error", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
    else setLoading(false);
  }, [user?.id, load]);

  const act = async (sellerId: number, action: string, reason?: string) => {
    setBusyId(sellerId);
    try {
      await api("/admin?resource=sellers", { method: "PATCH", body: JSON.stringify({ sellerId, action, reason }) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const saveCommission = async (sellerId: number) => {
    setBusyId(sellerId);
    try {
      await api("/admin?resource=sellers", {
        method: "PATCH",
        body: JSON.stringify({ sellerId, action: "commission", commissionPercent: Number(commission[sellerId]) }),
      });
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
      <h1 className="text-xl font-bold tracking-tight">{t("admin.sellers")}</h1>
      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-3">
          {items.map((seller) => (
            <Card key={seller.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{seller.displayName}</p>
                  <p className="text-[11px] text-muted">
                    {seller.username ? `@${seller.username} · ` : ""}/store/{seller.slug} · {money(seller.salesCount)} ·{" "}
                    {new Date(seller.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Rating value={seller.ratingAvg} count={seller.ratingCount} />
                  <Badge tone={seller.status === "approved" ? "approved" : seller.status === "blocked" ? "blocked" : "pending"}>{t(`status.${seller.status}`)}</Badge>
                </div>
              </div>
              {seller.about && <p className="text-xs text-muted">{seller.about}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" loading={busyId === seller.id} onClick={() => void act(seller.id, "approve")}>{t("admin.approve")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === seller.id} onClick={() => void act(seller.id, "reject", "Недостаточно данных")}>{t("admin.reject")}</Button>
                <Button size="sm" variant="danger" loading={busyId === seller.id} onClick={() => void act(seller.id, "block", "Нарушение правил")}>{t("admin.block")}</Button>
                <Input
                  className="w-28"
                  value={commission[seller.id] ?? seller.commissionOverride ?? ""}
                  placeholder="%"
                  onChange={(event) => setCommission({ ...commission, [seller.id]: event.target.value })}
                />
                <Button size="sm" variant="outline" loading={busyId === seller.id} onClick={() => void saveCommission(seller.id)}>{t("admin.commissions")}</Button>
              </div>
              {seller.statusReason && <p className="text-[11px] text-muted">{seller.statusReason}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
