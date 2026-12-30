"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useTheme } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Label, Select, Spinner, StatCard } from "@/components/ui";

type ReferralStats = { code: string; clicks: number; registrations: number; completed: number; rewardPoints: number; note: string; invited: { id: number; status: string; rewardPoints: number; createdAt: string }[] };

export default function ProfilePage() {
  const { t, locale, setLocale } = useI18n();
  const { user, loading } = useAuth();
  const { theme, setTheme } = useTheme();
  const [referral, setReferral] = useState<ReferralStats | null>(null);

  useEffect(() => {
    if (user) api<ReferralStats>("/referrals").then(setReferral).catch(() => setReferral(null));
  }, [user?.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user)
    return <EmptyState title={t("cart.needAuth")} action={<Link href="/settings"><Button>{t("settings.title")}</Button></Link>} />;

  return (
    <div className="space-y-5">
      <Card className="flex items-center gap-4">
        {user.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.photoUrl} alt={user.firstName ?? ""} className="h-14 w-14 rounded-2xl object-cover" />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/20 text-xl text-accent">
            {(user.firstName ?? "U").slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="text-base font-semibold">{[user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || `#${user.id}`}</p>
          <p className="text-xs text-muted">{user.username ? `@${user.username}` : user.email}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {user.roles.map((role) => (
              <Badge key={role} tone={role === "admin" ? "rejected" : role === "seller" ? "approved" : "pending"}>{role}</Badge>
            ))}
            <Badge tone={user.status}>{t(`status.${user.status}` )}</Badge>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={t("common.orders")} value={user.testBalancePoints} hint="LumoGo test points" tone="accent" />
        <StatCard label={t("common.date")} value={new Date(user.createdAt).toLocaleDateString(locale === "ru" ? "ru-RU" : "en-US")} />
        <StatCard label={t("settings.language")} value={user.languageCode.toUpperCase()} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/orders" className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
          <p className="text-sm font-semibold">📦 {t("profile.orders")}</p>
          <p className="text-xs text-muted">{t("profile.history")}</p>
        </Link>
        <Link href="/favorites" className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
          <p className="text-sm font-semibold">❤️ {t("profile.favorites")}</p>
          <p className="text-xs text-muted">{t("nav.favorites")}</p>
        </Link>
        <Link href="/notifications" className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
          <p className="text-sm font-semibold">🔔 {t("nav.notifications")}</p>
          <p className="text-xs text-muted">{t("settings.notifications")}</p>
        </Link>
        <Link href="/support" className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
          <p className="text-sm font-semibold">🎧 {t("nav.support")}</p>
          <p className="text-xs text-muted">{t("support.title")}</p>
        </Link>
        {user.seller && (
          <Link href="/seller" className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
            <p className="text-sm font-semibold">🏬 {t("seller.title")}</p>
            <p className="text-xs text-muted">{user.seller.displayName} · {user.seller.status}</p>
          </Link>
        )}
        {(user.roles.includes("admin") || user.roles.includes("moderator")) && (
          <Link href="/admin" className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
            <p className="text-sm font-semibold">🛡 {t("admin.title")}</p>
            <p className="text-xs text-muted">{t("admin.dashboard" )}</p>
          </Link>
        )}
      </div>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("profile.referral")}</h2>
        {!referral ? (
          <p className="text-xs text-muted">{t("common.loading")}</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <StatCard label={t("profile.referralCode")} value={referral.code} tone="accent" />
              <StatCard label={t("profile.referralClicks")} value={referral.clicks} />
              <StatCard label={t("profile.referralSignups")} value={referral.registrations} />
              <StatCard label="LumoGo" value={referral.rewardPoints} tone="accent2" />
            </div>
            <p className="text-[11px] text-muted">{referral.note}</p>
          </>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("settings.title")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>{t("settings.theme")}</Label>
            <Select value={theme} onChange={(event) => setTheme(event.target.value as "dark")}>
              <option value="dark">{t("settings.themeDark")}</option>
              <option value="light">{t("settings.themeLight")}</option>
              <option value="system">{t("settings.themeSystem")}</option>
            </Select>
          </div>
          <div>
            <Label>{t("settings.language")}</Label>
            <Select value={locale} onChange={(event) => setLocale(event.target.value as "ru")}>
              <option value="ru">Русский</option>
              <option value="en">English</option>
            </Select>
          </div>
        </div>
        <Link href="/settings" className="inline-block text-xs font-medium text-accent">{t("settings.notifications")} →</Link>
      </Card>
    </div>
  );
}
