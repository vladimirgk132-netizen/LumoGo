"use client";

import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Button, Card, EmptyState, Input, Label, Spinner, Textarea } from "@/components/ui";

type SellerSettings = { id: number; displayName: string; slug: string; about: string | null; logoUrl: string | null; bannerUrl: string | null; status: string; commissionOverride: string | null };

export default function SellerSettingsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [seller, setSeller] = useState<SellerSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user?.seller) return setLoading(false);
    api<{ seller: SellerSettings }>("/seller?resource=settings")
      .then((res) => setSeller(res.seller))
      .catch((e) => push(e instanceof Error ? e.message : "error", "error"))
      .finally(() => setLoading(false));
  }, [user?.seller?.id]);

  const save = async () => {
    if (!seller) return;
    setBusy(true);
    try {
      await api("/seller?resource=settings", {
        method: "POST",
        body: JSON.stringify({
          displayName: seller.displayName,
          about: seller.about,
          logoUrl: seller.logoUrl,
          bannerUrl: seller.bannerUrl,
        }),
      });
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!seller) return <EmptyState title={t("seller.title")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("seller.settings")}</h1>
      <Card className="space-y-3">
        <div>
          <Label>{t("seller.form.title")}</Label>
          <Input value={seller.displayName} onChange={(event) => setSeller({ ...seller, displayName: event.target.value })} />
        </div>
        <div>
          <Label>{t("common.description")}</Label>
          <Textarea rows={4} value={seller.about ?? ""} onChange={(event) => setSeller({ ...seller, about: event.target.value })} />
        </div>
        <div>
          <Label>Логотип</Label>
          <Input value={seller.logoUrl ?? ""} onChange={(event) => setSeller({ ...seller, logoUrl: event.target.value })} />
        </div>
        <div>
          <Label>Баннер</Label>
          <Input value={seller.bannerUrl ?? ""} onChange={(event) => setSeller({ ...seller, bannerUrl: event.target.value })} />
        </div>
        <p className="text-[11px] text-muted">slug: {seller.slug} · комиссия: {seller.commissionOverride ?? "по умолчанию"}</p>
        <Button loading={busy} onClick={() => void save()}>{t("common.save")}</Button>
      </Card>
    </div>
  );
}
