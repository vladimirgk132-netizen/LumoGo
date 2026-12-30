"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useAuth, useI18n } from "@/components/providers";
import { ProductGrid } from "@/components/product-card";
import { Badge, Button, Card, EmptyState, Input, SectionHeader, Spinner, StatCard } from "@/components/ui";
import type { CatalogProduct } from "@/server/products";

type HomePayload = {
  categories: { id: number; parentId: number | null; slug: string; nameRu: string; nameEn: string; icon: string | null }[];
  banners: { id: number; title: string; subtitle: string | null; imageUrl: string | null; linkUrl: string | null }[];
  ads: { id: number; title: string; imageUrl: string | null; linkUrl: string | null; placement: string }[];
  collections: { id: number; slug: string; title: string; subtitle: string | null; products: { id: number; title: string; priceCents: number }[] }[];
  popular: CatalogProduct[];
  fresh: CatalogProduct[];
  discounted: CatalogProduct[];
  sellers: { id: number; displayName: string; slug: string; logoUrl: string | null; ratingAvg: string; salesCount: number; about: string | null }[];
  recentlyViewed: CatalogProduct[];
  announcement: { enabled: boolean; text: string };
  promotionNote: string;
};

export default function HomePage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<number[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const viewed = localStorage.getItem("lumogo_viewed") ?? "";
      const payload = await api<HomePayload>(`/home?viewed=${encodeURIComponent(viewed)}`);
      setData(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!user) return setFavorites([]);
    api<{ ids: number[] }>("/favorites")
      .then((res) => setFavorites(res.ids))
      .catch(() => setFavorites([]));
  }, [user?.id]);

  const toggleFavorite = async (product: CatalogProduct) => {
    try {
      const res = await api<{ favorite: boolean }>(`/products/${product.id}`, {
        method: "POST",
        body: JSON.stringify({ action: "favorite" }),
      });
      setFavorites((prev) => (res.favorite ? [...prev, product.id] : prev.filter((id) => id !== product.id)));
      localStorage.setItem("lumogo_viewed", [product.id, localStorage.getItem("lumogo_viewed") ?? ""].filter(Boolean).join(","));
    } catch {
      /* favorites require auth */
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (error || !data)
    return <EmptyState title={t("common.error")} hint={error ?? undefined} action={<Button onClick={() => void load()}>{t("common.retry")}</Button>} />;

  const roots = data.categories.filter((c) => !c.parentId);

  return (
    <div className="space-y-8">
      {data.announcement.enabled && data.announcement.text && (
        <div className="rounded-3xl border border-accent/40 bg-accent/10 px-4 py-3 text-xs text-accent">{data.announcement.text}</div>
      )}

      <section className="rounded-3xl border border-border bg-card p-5">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{t("home.bannerTitle")}</h1>
        <p className="mt-1 text-sm text-muted">{t("app.tagline")}</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            window.location.href = `/catalog?q=${encodeURIComponent(query)}`;
          }}
        >
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("common.search")} />
          <Button type="submit">{t("common.search")}</Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {data.categories.slice(0, 8).map((category) => (
            <Link key={category.id} href={`/catalog?categoryId=${category.id}`} className="rounded-2xl border border-border bg-surface px-3 py-1.5 text-xs">
              {category.icon} {locale === "ru" ? category.nameRu : category.nameEn}
            </Link>
          ))}
        </div>
      </section>

      {data.banners.length > 0 && (
        <section className="no-scrollbar flex gap-3 overflow-x-auto">
          {data.banners.map((banner) => (
            <Link
              key={banner.id}
              href={banner.linkUrl ?? "/catalog"}
              className="relative min-w-[280px] flex-1 overflow-hidden rounded-3xl border border-border bg-surface"
            >
              {banner.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={banner.imageUrl} alt={banner.title} className="h-40 w-full object-cover opacity-70" />
              )}
              <div className="absolute inset-0 flex flex-col justify-end gap-1 bg-gradient-to-t from-black/85 to-transparent p-4">
                <p className="text-base font-semibold text-white">{banner.title}</p>
                {banner.subtitle && <p className="text-xs text-white/70">{banner.subtitle}</p>}
              </div>
            </Link>
          ))}
        </section>
      )}

      <section>
        <SectionHeader title={t("home.categories")} href="/catalog" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {roots.map((category) => (
            <Link
              key={category.id}
              href={`/catalog?categoryId=${category.id}`}
              className="flex flex-col gap-1 rounded-3xl border border-border bg-card p-4 transition hover:border-accent"
            >
              <span className="text-2xl">{category.icon}</span>
              <span className="text-sm font-medium">{locale === "ru" ? category.nameRu : category.nameEn}</span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader title={t("home.popular")} href="/catalog?sort=popular" />
        <ProductGrid products={data.popular} favorites={favorites} onFavorite={toggleFavorite} />
      </section>

      {data.collections.length > 0 && (
        <section>
          <SectionHeader title={t("home.collections")} />
          <div className="space-y-3">
            {data.collections
              .filter((collection) => collection.products.length)
              .map((collection) => (
                <Card key={collection.id}>
                  <p className="text-sm font-semibold">{collection.title}</p>
                  {collection.subtitle && <p className="text-xs text-muted">{collection.subtitle}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {collection.products.map((product) => (
                      <Link
                        key={product.id}
                        href={`/product/${product.id}`}
                        className="rounded-2xl border border-border bg-surface px-3 py-2 text-xs hover:border-accent"
                      >
                        {product.title}
                      </Link>
                    ))}
                  </div>
                </Card>
              ))}
          </div>
        </section>
      )}

      <section>
        <SectionHeader title={t("home.fresh")} href="/catalog?sort=new" />
        <ProductGrid products={data.fresh} favorites={favorites} onFavorite={toggleFavorite} />
      </section>

      <section>
        <SectionHeader title={t("home.discounts")} href="/catalog?discounted=1" />
        <ProductGrid products={data.discounted} favorites={favorites} onFavorite={toggleFavorite} />
      </section>

      {data.recentlyViewed.length > 0 && (
        <section>
          <SectionHeader title={t("home.recent")} />
          <ProductGrid products={data.recentlyViewed} favorites={favorites} onFavorite={toggleFavorite} />
        </section>
      )}

      <section>
        <SectionHeader title={t("home.sellers")} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.sellers.map((seller) => (
            <Link key={seller.id} href={`/store/${seller.id}`} className="rounded-3xl border border-border bg-card p-4 hover:border-accent">
              <div className="flex items-center gap-3">
                {seller.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={seller.logoUrl} alt={seller.displayName} className="h-10 w-10 rounded-2xl object-cover" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{seller.displayName}</p>
                  <p className="text-[11px] text-muted">
                    ★ {Number(seller.ratingAvg).toFixed(1)} · {seller.salesCount} {t("common.sales").toLowerCase()}
                  </p>
                </div>
              </div>
              {seller.about && <p className="mt-2 line-clamp-2 text-xs text-muted">{seller.about}</p>}
            </Link>
          ))}
        </div>
      </section>

      {!user && (
        <Card className="flex flex-col items-start gap-3">
          <p className="text-sm font-medium">{t("cart.needAuth")}</p>
          <div className="flex flex-wrap gap-2">
            <Badge tone="pending">{t("app.testMode")}</Badge>
            <Badge>{t("ai.title")}</Badge>
          </div>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={t("home.popular")} value={data.popular.length} tone="accent" />
        <StatCard label={t("home.fresh")} value={data.fresh.length} />
        <StatCard label={t("home.discounts")} value={data.discounted.length} tone="accent2" />
      </div>

      <p className="text-center text-[11px] text-muted">{data.promotionNote}</p>
      <p className="text-center text-[11px] text-muted">
        {t("delivery.auto")} · {t("delivery.manual")} · {t("delivery.file")} · {t("delivery.code")} · {t("delivery.service")}
      </p>
      <span className="hidden">{t("nav.seller" )}</span>
    </div>
  );
}
