"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, money, useAuth, useI18n } from "@/components/providers";
import { Card, EmptyState, Spinner, StatCard } from "@/components/ui";

type AdminStats = {
  users: number;
  sellers: number;
  products: number;
  orders: number;
  openDisputes: number;
  openTickets: number;
  openReports: number;
  pendingProducts: number;
  revenueCents: number;
  commissionCents: number;
  referralClicks: number;
  ai: { total: number; approved: number; rejected: number; needsReview: number; needsEdit: number; failed: number; avgDurationMs: number };
};

const SECTIONS = [
  { href: "/admin/users", label: "admin.users", icon: "👥" },
  { href: "/admin/sellers", label: "admin.sellers", icon: "🏬" },
  { href: "/admin/moderation", label: "admin.products", icon: "🛡" },
  { href: "/admin/orders", label: "admin.orders", icon: "🧾" },
  { href: "/admin/platform", label: "admin.settings", icon: "⚙️" },
  { href: "/admin/ai", label: "admin.ai", icon: "🤖" },
  { href: "/admin/audit", label: "admin.audit", icon: "🧮" },
];

export default function AdminDashboardPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return setLoading(false);
    api<AdminStats>("/admin?resource=stats")
      .then(setStats)
      .catch((e) => setError(e instanceof Error ? e.message : "error"))
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (error) return <EmptyState title={t("common.error")} hint={error} />;
  if (!stats) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold tracking-tight">{t("admin.title")}</h1>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("admin.users")} value={stats.users} tone="accent" />
        <StatCard label={t("admin.sellers")} value={stats.sellers} />
        <StatCard label={t("common.products")} value={stats.products} />
        <StatCard label={t("common.orders")} value={stats.orders} />
        <StatCard label={t("seller.revenue")} value={money(stats.revenueCents)} tone="accent2" />
        <StatCard label={t("seller.commission")} value={money(stats.commissionCents)} />
        <StatCard label={t("admin.disputes")} value={stats.openDisputes} />
        <StatCard label={t("admin.support")} value={stats.openTickets} />
      </div>

      <Card className="space-y-2">
        <h2 className="text-sm font-semibold">{t("admin.ai")} — LumoGo AI</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label={t("common.all")} value={stats.ai.total} />
          <StatCard label={t("ai.statusApproved")} value={stats.ai.approved} tone="accent" />
          <StatCard label={t("ai.statusRejected")} value={stats.ai.rejected} tone="accent2" />
          <StatCard label={t("ai.statusNeedsReview")} value={stats.ai.needsReview} />
        </div>
        <p className="text-[11px] text-muted">
          {t("ai.statusNeedsEdit")}: {stats.ai.needsEdit} · ошибок AI: {stats.ai.failed} · среднее время: {Math.round(stats.ai.avgDurationMs)} мс
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((section) => (
          <Link key={section.href} href={section.href} className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
            <p className="text-lg">{section.icon}</p>
            <p className="text-sm font-medium">{t(section.label)}</p>
          </Link>
        ))}
      </div>

      <p className="text-[11px] text-muted">
        {t("admin.reports")}: {stats.openReports} · {t("admin.commissions")}: {stats.commissionCents > 0 ? money(stats.commissionCents) : "—"} · {t("profile.referralClicks")}: {stats.referralClicks}
      </p>
    </div>
  );
}
