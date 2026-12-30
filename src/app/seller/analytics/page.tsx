"use client";

import { useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Card, EmptyState, Input, Label, Select, Spinner, StatCard, Button } from "@/components/ui";

type Analytics = {
  productsCount: number;
  publishedCount: number;
  moderationCount: number;
  ordersCount: number;
  revenueCents: number;
  commissionCents: number;
  earningsCents: number;
  daily: { day: string; revenueCents: number; orders: number }[];
  topProducts: { id: number; title: string; salesCount: number; status: string }[];
};

export default function SellerAnalyticsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.seller) return setLoading(false);
    api<Analytics>("/seller?resource=overview")
      .then((res) => setData(res as unknown as Analytics))
      .catch((e) => push(e instanceof Error ? e.message : "error", "error"))
      .finally(() => setLoading(false));
  }, [user?.seller?.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!data) return <EmptyState title={t("seller.title")} />;

  const max = Math.max(1, ...data.daily.map((d) => d.revenueCents));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("seller.analytics")}</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("seller.revenue")} value={money(data.revenueCents)} tone="accent" />
        <StatCard label={t("seller.commission")} value={money(data.commissionCents)} />
        <StatCard label={t("seller.earnings")} value={money(data.earningsCents)} tone="accent2" />
        <StatCard label={t("common.orders")} value={data.ordersCount} />
      </div>
      <Card>
        <p className="mb-3 text-sm font-semibold">{t("seller.analytics")}</p>
        {data.daily.length === 0 ? (
          <p className="text-xs text-muted">{t("common.empty")}</p>
        ) : (
          <div className="flex h-40 items-end gap-1">
            {data.daily.map((day) => (
              <div key={day.day} className="flex flex-1 flex-col items-center gap-1">
                <div className="w-full rounded-t-lg bg-accent/70" style={{ height: `${Math.max(6, (day.revenueCents / max) * 100)}%` }} />
                <span className="text-[9px] text-muted">{day.day.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="space-y-2">
        <p className="text-sm font-semibold">{t("common.products")}</p>
        {data.topProducts.map((product) => (
          <div key={product.id} className="flex items-center justify-between rounded-2xl bg-surface p-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{product.title}</span>
            <span>{product.salesCount}</span>
          </div>
        ))}
      </Card>
      <Card className="space-y-3">
        <p className="text-sm font-semibold">{t("seller.promo")}</p>
        <p className="text-[11px] text-muted">{t("ai.title")} · {t("app.testMode")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <Label>{t("common.status")}</Label>
            <Input value={`${data.publishedCount}/${data.productsCount}`} readOnly />
          </div>
          <div>
            <Label>{t("status.pending")}</Label>
            <Select disabled value={String(data.moderationCount)}>
              <option value={String(data.moderationCount)}>{data.moderationCount}</option>
            </Select>
          </div>
        </div>
        <Button variant="outline" onClick={() => window.location.reload()}>{t("common.retry")}</Button>
      </Card>
    </div>
  );
}
