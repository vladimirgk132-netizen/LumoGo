"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, money, useAuth, useI18n } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Spinner, StatCard } from "@/components/ui";
import type { TranslationKey } from "@/lib/i18n";

type Overview = {
  seller: { id: number; displayName: string; slug: string; status: string; about: string | null; logoUrl: string | null; ratingAvg: string; ratingCount: number; salesCount: number };
  analytics: { productsCount: number; publishedCount: number; moderationCount: number; ordersCount: number; revenueCents: number; commissionCents: number; earningsCents: number; daily: { day: string; revenueCents: number; orders: number }[]; topProducts: { id: number; title: string; salesCount: number; status: string }[] };
  commissionRate: number;
  platformCommissionRate: number;
  payoutNote: string;
};

export default function SellerOverviewPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.seller) return setLoading(false);
    api<Overview>("/seller?resource=overview")
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "error"))
      .finally(() => setLoading(false));
  }, [user?.seller?.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user?.seller)
    return (
      <EmptyState
        title={t("seller.title")}
        hint="Создайте профиль продавца, чтобы публиковать цифровые товары."
        action={<Link href="/settings"><Button>{t("settings.title")}</Button></Link>}
      />
    );
  if (error) return <EmptyState title={t("common.error")} hint={error} action={<Button onClick={() => window.location.reload()}>{t("common.retry")}</Button>} />;
  if (!data) return null;

  const maxRevenue = Math.max(1, ...data.analytics.daily.map((d) => d.revenueCents));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t("seller.title")}</h1>
          <p className="text-xs text-muted">{data.seller.displayName}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={data.seller.status === "approved" ? "approved" : "pending"}>{t(`status.${data.seller.status}`)}</Badge>
          <Link href="/seller/products/new">
            <Button size="sm">+ {t("seller.newProduct")}</Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("seller.revenue")} value={money(data.analytics.revenueCents)} tone="accent" />
        <StatCard label={t("seller.commission")} value={`${data.commissionRate}% · ${money(data.analytics.commissionCents)}`} hint={`платформа: ${data.platformCommissionRate}%`} />
        <StatCard label={t("seller.earnings")} value={money(data.analytics.earningsCents)} tone="accent2" />
        <StatCard label={t("common.orders")} value={data.analytics.ordersCount} />
      </div>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("seller.analytics")}</h2>
        {data.analytics.daily.length === 0 ? (
          <p className="text-xs text-muted">{t("common.empty")}</p>
        ) : (
          <div className="flex h-32 items-end gap-1">
            {data.analytics.daily.map((day) => (
              <div key={day.day} className="flex flex-1 flex-col items-center gap-1">
                <div className="w-full rounded-t-lg bg-accent/70" style={{ height: `${Math.max(6, (day.revenueCents / maxRevenue) * 100)}%` }} />
                <span className="text-[9px] text-muted">{day.day.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="text-sm font-semibold">{t("common.products")}</h2>
          <p className="text-xs text-muted">
            {t("common.all")}: {data.analytics.productsCount} · {t("status.approved")}: {data.analytics.publishedCount} · {t("status.pending")}: {data.analytics.moderationCount}
          </p>
          <div className="space-y-2">
            {data.analytics.topProducts.map((product) => (
              <div key={product.id} className="flex items-center justify-between gap-2 rounded-2xl bg-surface p-2 text-xs">
                <Link href={`/product/${product.id}`} className="min-w-0 flex-1 truncate hover:text-accent">{product.title}</Link>
                <Badge tone={product.status}>{t(`status.${product.status}`)}</Badge>
                <span>{product.salesCount}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="space-y-2">
          <h2 className="text-sm font-semibold">{t("seller.settings")}</h2>
          <p className="text-xs text-muted">{data.seller.about}</p>
          <p className="text-xs text-muted">
            ★ {Number(data.seller.ratingAvg).toFixed(1)} ({data.seller.ratingCount}) · {data.seller.salesCount} {t("common.sales").toLowerCase()}
          </p>
          <Link href={`/store/${data.seller.id}`} className="inline-block text-xs font-medium text-accent">{t("product.viewStore")} →</Link>
          <p className="text-[11px] text-muted">{data.payoutNote}</p>
          <span className="hidden">{t("seller.ai")}</span>
        </Card>
      </div>
    </div>
  );
}
