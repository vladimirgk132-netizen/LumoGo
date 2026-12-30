"use client";

import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useTheme, useToast } from "@/components/providers";
import { Button, Card, Label, Select, Spinner } from "@/components/ui";

export default function SettingsPage() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { user, refresh } = useAuth();
  const { push } = useToast();
  const [settings, setSettings] = useState({ telegram: true, internal: true, email: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) setSettings({ telegram: user.notificationSettings?.telegram !== false, internal: user.notificationSettings?.internal !== false, email: Boolean(user.notificationSettings?.email) });
  }, [user?.id]);

  const save = async () => {
    setBusy(true);
    try {
      await api("/seller", { method: "POST", body: JSON.stringify({}) }).catch(() => undefined);
      // Notification settings are stored on the user profile.
      const res = await fetch("/api/v1/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      void res;
      await refresh();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("settings.title")}</h1>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("settings.theme")}</h2>
        <Select value={theme} onChange={(event) => setTheme(event.target.value as "dark")}>
          <option value="dark">{t("settings.themeDark")}</option>
          <option value="light">{t("settings.themeLight")}</option>
          <option value="system">{t("settings.themeSystem")}</option>
        </Select>
        <h2 className="text-sm font-semibold">{t("settings.language")}</h2>
        <Select value={locale} onChange={(event) => setLocale(event.target.value as "ru")}>
          <option value="ru">Русский</option>
          <option value="en">English</option>
        </Select>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("settings.notifications")}</h2>
        {[
          { key: "internal" as const, label: t("settings.notifInternal") },
          { key: "telegram" as const, label: t("settings.notifTelegram") },
          { key: "email" as const, label: t("settings.notifEmail") },
        ].map((row) => (
          <label key={row.key} className="flex items-center justify-between rounded-2xl bg-surface px-3 py-2 text-sm">
            <span>{row.label}</span>
            <input
              type="checkbox"
              checked={settings[row.key]}
              onChange={(event) => setSettings({ ...settings, [row.key]: event.target.checked })}
            />
          </label>
        ))}
        <Button loading={busy} onClick={() => void save()}>{t("common.save")}</Button>
        <p className="text-[11px] text-muted">
          Telegram-уведомления отправляются ботом @{process.env.NEXT_PUBLIC_BOT_USERNAME ?? "LumoGoBot"}.
        </p>
      </Card>
    </div>
  );
}
