"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner, Tabs } from "@/components/ui";

type PlatformConfig = { commissionPercent: number; minOrderCents: number; registration: string; aiModerationEnabled: boolean; promoEnabled: boolean; referralRewardPoints: number; announcement: { enabled: boolean; text: string }; maintenance: boolean };
type Category = { id: number; nameRu: string; nameEn: string; slug: string; isActive: boolean; sortOrder: number };
type Banner = { id: number; title: string; subtitle: string | null; isActive: boolean; sortOrder: number };
type Ad = { id: number; title: string; placement: string; status: string; weight: number; impressions: number; clicks: number };
type Collection = { id: number; title: string; slug: string; isActive: boolean; productIds: number[] };
type Promo = { id: number; code: string; value: number; discountType: string; isActive: boolean; maxUses: number; usedCount: number };

export default function AdminPlatformPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState("settings");
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newCategory, setNewCategory] = useState({ slug: "", nameRu: "", nameEn: "", parentId: "" });
  const [newBanner, setNewBanner] = useState({ title: "", subtitle: "", imageUrl: "", linkUrl: "" });
  const [newAd, setNewAd] = useState({ title: "", imageUrl: "", linkUrl: "", placement: "home_hero" });
  const [newPromo, setNewPromo] = useState({ code: "", value: "10", discountType: "percent", maxUses: "100" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [settings, cat, adsData, promoData] = await Promise.all([
        api<{ config: PlatformConfig }>("/admin?resource=settings"),
        api<{ flat: Category[] }>("/categories"),
        api<{ items: Ad[]; banners: Banner[]; collections: Collection[] }>("/admin?resource=ads&limit=50"),
        api<{ items: Promo[] }>("/admin?resource=promo&limit=50"),
      ]);
      setConfig(settings.config);
      setCategories(cat.flat);
      setAds(adsData.items);
      setBanners(adsData.banners);
      setCollections(adsData.collections);
      setPromos(promoData.items);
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

  const saveConfig = async () => {
    if (!config) return;
    setBusy(true);
    try {
      await api("/admin?resource=settings", { method: "PATCH", body: JSON.stringify(config) });
      push(t("common.success"), "success");
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const create = async (resource: string, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api(`/admin?resource=${resource}`, { method: "POST", body: JSON.stringify(body) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const patch = async (resource: string, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api(`/admin?resource=${resource}`, { method: "PATCH", body: JSON.stringify(body) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (resource: string, id: number) => {
    setBusy(true);
    try {
      await api(`/admin?resource=${resource}&id=${id}`, { method: "DELETE" });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("admin.settings")}</h1>
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "settings", label: t("admin.settings") },
          { id: "categories", label: t("admin.categories") },
          { id: "ads", label: t("admin.ads") },
          { id: "promo", label: t("admin.promo") },
        ]}
      />

      {tab === "settings" && config && (
        <Card className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>{t("seller.commission")} (%)</Label>
              <Input value={config.commissionPercent} onChange={(event) => setConfig({ ...config, commissionPercent: Number(event.target.value) })} />
            </div>
            <div>
              <Label>Минимальный заказ (коп.)</Label>
              <Input value={config.minOrderCents} onChange={(event) => setConfig({ ...config, minOrderCents: Number(event.target.value) })} />
            </div>
            <div>
              <Label>{t("profile.referral")} (баллы)</Label>
              <Input value={config.referralRewardPoints} onChange={(event) => setConfig({ ...config, referralRewardPoints: Number(event.target.value) })} />
            </div>
            <div>
              <Label>Регистрация продавцов</Label>
              <Select value={config.registration} onChange={(event) => setConfig({ ...config, registration: event.target.value })}>
                <option value="open">open</option>
                <option value="review">review</option>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <label className="flex items-center justify-between rounded-2xl bg-surface px-3 py-2 text-sm">
              <span>{t("ai.title")} enabled</span>
              <input type="checkbox" checked={config.aiModerationEnabled} onChange={(event) => setConfig({ ...config, aiModerationEnabled: event.target.checked })} />
            </label>
            <label className="flex items-center justify-between rounded-2xl bg-surface px-3 py-2 text-sm">
              <span>{t("admin.promo")} enabled</span>
              <input type="checkbox" checked={config.promoEnabled} onChange={(event) => setConfig({ ...config, promoEnabled: event.target.checked })} />
            </label>
            <label className="flex items-center justify-between rounded-2xl bg-surface px-3 py-2 text-sm">
              <span>Announcement</span>
              <input type="checkbox" checked={config.announcement.enabled} onChange={(event) => setConfig({ ...config, announcement: { ...config.announcement, enabled: event.target.checked } })} />
            </label>
            <Input value={config.announcement.text} onChange={(event) => setConfig({ ...config, announcement: { ...config.announcement, text: event.target.value } })} />
          </div>
          <Button loading={busy} onClick={() => void saveConfig()}>{t("common.save")}</Button>
        </Card>
      )}

      {tab === "categories" && (
        <div className="space-y-3">
          <Card className="grid gap-3 sm:grid-cols-2">
            <Input value={newCategory.slug} placeholder="slug" onChange={(event) => setNewCategory({ ...newCategory, slug: event.target.value })} />
            <Input value={newCategory.nameRu} placeholder="RU" onChange={(event) => setNewCategory({ ...newCategory, nameRu: event.target.value })} />
            <Input value={newCategory.nameEn} placeholder="EN" onChange={(event) => setNewCategory({ ...newCategory, nameEn: event.target.value })} />
            <Select value={newCategory.parentId} onChange={(event) => setNewCategory({ ...newCategory, parentId: event.target.value })}>
              <option value="">—</option>
              {categories.filter((c) => c.slug).map((c) => <option key={c.id} value={c.id}>{c.nameRu}</option>)}
            </Select>
            <Button loading={busy} onClick={() => void create("categories", { ...newCategory, parentId: newCategory.parentId ? Number(newCategory.parentId) : null })}>{t("common.create")}</Button>
          </Card>
          {categories.map((category) => (
            <Card key={category.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{category.nameRu} / {category.nameEn}</p>
                <p className="text-[11px] text-muted">/{category.slug}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={category.isActive ? "approved" : "hidden"}>{category.isActive ? "on" : "off"}</Badge>
                <Button size="sm" variant="outline" loading={busy} onClick={() => void patch("categories", { categoryId: category.id, isActive: !category.isActive })}>{t("common.edit")}</Button>
                <Button size="sm" variant="danger" loading={busy} onClick={() => void remove("categories", category.id)}>{t("common.delete")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "ads" && (
        <div className="space-y-3">
          <Card className="grid gap-3 sm:grid-cols-2">
            <Input value={newAd.title} placeholder="Заголовок" onChange={(event) => setNewAd({ ...newAd, title: event.target.value })} />
            <Select value={newAd.placement} onChange={(event) => setNewAd({ ...newAd, placement: event.target.value })}>
              <option value="home_hero">home_hero</option>
              <option value="home_strip">home_strip</option>
              <option value="catalog_top">catalog_top</option>
              <option value="product_sidebar">product_sidebar</option>
            </Select>
            <Input value={newAd.imageUrl} placeholder="image url" onChange={(event) => setNewAd({ ...newAd, imageUrl: event.target.value })} />
            <Input value={newAd.linkUrl} placeholder="link url" onChange={(event) => setNewAd({ ...newAd, linkUrl: event.target.value })} />
            <Button loading={busy} onClick={() => void create("ads", newAd)}>{t("common.create")}</Button>
          </Card>
          {ads.map((ad) => (
            <Card key={ad.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{ad.title}</p>
                <p className="text-[11px] text-muted">{ad.placement} · {ad.impressions} показов · {ad.clicks} кликов</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={ad.status === "active" ? "approved" : "hidden"}>{ad.status}</Badge>
                <Button size="sm" variant="outline" loading={busy} onClick={() => void patch("ads", { adId: ad.id, status: ad.status === "active" ? "inactive" : "active", weight: ad.weight })}>{t("common.edit")}</Button>
                <Button size="sm" variant="danger" loading={busy} onClick={() => void remove("ads", ad.id)}>{t("common.delete")}</Button>
              </div>
            </Card>
          ))}

          <Card className="grid gap-3 sm:grid-cols-2">
            <Input value={newBanner.title} placeholder="Баннер" onChange={(event) => setNewBanner({ ...newBanner, title: event.target.value })} />
            <Input value={newBanner.subtitle} placeholder="Подзаголовок" onChange={(event) => setNewBanner({ ...newBanner, subtitle: event.target.value })} />
            <Input value={newBanner.imageUrl} placeholder="image" onChange={(event) => setNewBanner({ ...newBanner, imageUrl: event.target.value })} />
            <Input value={newBanner.linkUrl} placeholder="link" onChange={(event) => setNewBanner({ ...newBanner, linkUrl: event.target.value })} />
            <Button loading={busy} onClick={() => void create("banners", newBanner)}>{t("common.create")}</Button>
          </Card>
          {banners.map((banner) => (
            <Card key={banner.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{banner.title}</p>
                <p className="text-[11px] text-muted">{banner.subtitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={banner.isActive ? "approved" : "hidden"}>{banner.isActive ? "on" : "off"}</Badge>
                <Button size="sm" variant="outline" loading={busy} onClick={() => void patch("banners", { bannerId: banner.id, isActive: !banner.isActive })}>{t("common.edit")}</Button>
                <Button size="sm" variant="danger" loading={busy} onClick={() => void remove("banners", banner.id)}>{t("common.delete")}</Button>
              </div>
            </Card>
          ))}

          <Card className="space-y-2">
            <p className="text-sm font-semibold">{t("home.collections")}</p>
            {collections.map((collection) => (
              <div key={collection.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface p-2">
                <div>
                  <p className="text-sm">{collection.title}</p>
                  <p className="text-[11px] text-muted">/{collection.slug} · {collection.productIds.length} товаров</p>
                </div>
                <Button size="sm" variant="outline" loading={busy} onClick={() => void patch("collections", { collectionId: collection.id, isActive: !collection.isActive, productIds: collection.productIds })}>{t("common.edit")}</Button>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === "promo" && (
        <div className="space-y-3">
          <Card className="grid gap-3 sm:grid-cols-2">
            <Input value={newPromo.code} placeholder="CODE" onChange={(event) => setNewPromo({ ...newPromo, code: event.target.value.toUpperCase() })} />
            <Select value={newPromo.discountType} onChange={(event) => setNewPromo({ ...newPromo, discountType: event.target.value })}>
              <option value="percent">percent</option>
              <option value="fixed">fixed</option>
            </Select>
            <Input value={newPromo.value} placeholder="value" onChange={(event) => setNewPromo({ ...newPromo, value: event.target.value })} />
            <Input value={newPromo.maxUses} placeholder="max uses" onChange={(event) => setNewPromo({ ...newPromo, maxUses: event.target.value })} />
            <Button loading={busy} onClick={() => void create("promo", { ...newPromo, value: Number(newPromo.value), maxUses: Number(newPromo.maxUses) })}>{t("common.create")}</Button>
          </Card>
          {promos.map((promo) => (
            <Card key={promo.id} className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{promo.code}</p>
                <p className="text-[11px] text-muted">
                  {promo.discountType === "percent" ? `${promo.value}%` : `${promo.value} коп.`} · {promo.usedCount}/{promo.maxUses || "∞"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={promo.isActive ? "approved" : "hidden"}>{promo.isActive ? "on" : "off"}</Badge>
                <Button size="sm" variant="outline" loading={busy} onClick={() => void patch("promo", { promoId: promo.id, isActive: !promo.isActive })}>{t("common.edit")}</Button>
                <Button size="sm" variant="danger" loading={busy} onClick={() => void remove("promo", promo.id)}>{t("common.delete")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
