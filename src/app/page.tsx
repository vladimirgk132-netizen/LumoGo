"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useAuth, useI18n } from "@/components/providers";
import { ProductGrid } from "@/components/product-card";
import { Badge, Button, Card, EmptyState, Input, SectionHeader, Spinner } from "@/components/ui";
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

function SearchMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4.2 4.2" />
    </svg>
  );
}

function ArrowMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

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
  const hasProducts = data.popular.length + data.fresh.length + data.discounted.length > 0;
  const hasStoreContent = roots.length > 0 || hasProducts || data.sellers.length > 0;

  return (
    <div className="home-page space-y-8 md:space-y-10">
      {data.announcement.enabled && data.announcement.text && (
        <div className="flex items-start gap-3 rounded-2xl border border-accent/20 bg-accent/5 px-4 py-3 text-sm text-accent">
          <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-accent shadow-[0_0_12px_rgba(0,245,212,.8)]" />
          <span>{data.announcement.text}</span>
        </div>
      )}

      <section className="home-hero relative isolate overflow-hidden rounded-[2rem] border border-white/[0.08] px-5 py-7 sm:px-8 sm:py-9 lg:px-10 lg:py-11">
        <div className="home-hero-orb home-hero-orb-one" />
        <div className="home-hero-orb home-hero-orb-two" />
        <div className="relative z-10 max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Digital marketplace
          </div>
          <h1 className="max-w-xl text-[2rem] font-bold leading-[1.08] tracking-[-.045em] sm:text-4xl lg:text-5xl">
            {t("home.bannerTitle")}
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-muted sm:text-base">{t("app.tagline")}</p>

          <form
            className="home-search mt-6 flex w-full max-w-xl flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              window.location.href = `/catalog?q=${encodeURIComponent(query.trim())}`;
            }}
          >
            <label className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border border-white/[0.09] bg-black/30 px-4 transition focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-accent/10">
              <span className="text-muted"><SearchMark /></span>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("common.search")}
                aria-label={t("common.search")}
                className="min-w-0 border-0 bg-transparent px-0 py-4 shadow-none focus:border-0 focus:ring-0"
              />
            </label>
            <Button type="submit" className="min-h-[52px] rounded-2xl px-6 text-sm font-semibold">
              {t("common.search")}
              <ArrowMark />
            </Button>
          </form>

          {roots.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {roots.slice(0, 5).map((category) => (
                <Link
                  key={category.id}
                  href={`/catalog?categoryId=${category.id}`}
                  className="rounded-full border border-white/10 bg-white/[0.045] px-3 py-1.5 text-xs text-white/75 transition hover:border-accent/40 hover:bg-accent/10 hover:text-accent"
                >
                  {category.icon ? `${category.icon} ` : ""}{locale === "ru" ? category.nameRu : category.nameEn}
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute bottom-[-4.5rem] right-[-2rem] hidden h-64 w-64 rounded-full border border-accent/10 sm:block" />
        <div className="pointer-events-none absolute bottom-[-2rem] right-[1rem] hidden h-40 w-40 rounded-full border border-accent/10 sm:block" />
        <div className="pointer-events-none absolute bottom-10 right-12 hidden h-20 w-20 rounded-[1.8rem] border border-accent/20 bg-accent/5 shadow-[0_0_70px_rgba(0,245,212,.12)] sm:block" />
      </section>

      {data.banners.length > 0 && (
        <section className="no-scrollbar flex snap-x gap-3 overflow-x-auto pb-1">
          {data.banners.map((banner) => (
            <Link
              key={banner.id}
              href={banner.linkUrl ?? "/catalog"}
              className="group relative min-h-36 min-w-[min(82vw,340px)] flex-1 snap-start overflow-hidden rounded-3xl border border-border bg-surface sm:min-w-[280px]"
            >
              {banner.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={banner.imageUrl} alt={banner.title} className="absolute inset-0 h-full w-full object-cover opacity-65 transition duration-500 group-hover:scale-105" />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/40 to-transparent" />
              <div className="relative flex min-h-36 max-w-[85%] flex-col justify-end gap-1 p-5">
                <p className="text-base font-semibold text-white">{banner.title}</p>
                {banner.subtitle && <p className="text-xs leading-5 text-white/70">{banner.subtitle}</p>}
              </div>
            </Link>
          ))}
        </section>
      )}

      {roots.length > 0 ? (
        <section>
          <SectionHeader title={t("home.categories")} href="/catalog" />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {roots.map((category, index) => (
              <Link
                key={category.id}
                href={`/catalog?categoryId=${category.id}`}
                className="category-tile group flex min-h-28 items-end justify-between gap-2 rounded-2xl border border-white/[0.07] bg-card p-4 transition hover:-translate-y-0.5 hover:border-accent/40"
              >
                <div className="min-w-0">
                  <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-lg text-accent">
                    {category.icon || ["✦", "◇", "◈", "⌘"][index % 4]}
                  </span>
                  <span className="block line-clamp-2 text-sm font-semibold leading-5">{locale === "ru" ? category.nameRu : category.nameEn}</span>
                </div>
                <span className="mb-1 shrink-0 text-muted transition group-hover:translate-x-1 group-hover:text-accent"><ArrowMark /></span>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <section className="home-empty-strip">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-xl text-accent">◇</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Каталог скоро наполнится</p>
            <p className="mt-1 text-xs leading-5 text-muted">Здесь появятся категории цифровых товаров и услуг.</p>
          </div>
          <Link href="/catalog" className="shrink-0 text-xs font-semibold text-accent">Каталог <ArrowMark /></Link>
        </section>
      )}

      {data.popular.length > 0 ? (
        <section>
          <SectionHeader title={t("home.popular")} href="/catalog?sort=popular" />
          <ProductGrid products={data.popular} favorites={favorites} onFavorite={toggleFavorite} />
        </section>
      ) : !hasProducts ? (
        <section className="home-empty-panel">
          <div className="home-empty-art" aria-hidden="true"><span>✦</span><span>◇</span><span>✧</span></div>
          <div className="relative z-10 max-w-md">
            <Badge tone="active">LumoGo</Badge>
            <h2 className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">Витрина готова к запуску</h2>
            <p className="mt-2 text-sm leading-6 text-muted">Как только продавцы добавят товары, здесь появятся предложения, цены и рейтинги.</p>
            <Link href="/catalog" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2.5 text-sm font-semibold text-accent transition hover:bg-accent/15">
              Открыть каталог <ArrowMark />
            </Link>
          </div>
        </section>
      ) : null}

      {data.collections.filter((collection) => collection.products.length).length > 0 && (
        <section>
          <SectionHeader title={t("home.collections")} />
          <div className="grid gap-3 sm:grid-cols-2">
            {data.collections
              .filter((collection) => collection.products.length)
              .map((collection) => (
                <Card key={collection.id} className="border-white/[0.07]">
                  <p className="text-sm font-semibold">{collection.title}</p>
                  {collection.subtitle && <p className="mt-1 text-xs text-muted">{collection.subtitle}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {collection.products.map((product) => (
                      <Link key={product.id} href={`/product/${product.id}`} className="rounded-xl border border-border bg-surface px-3 py-2 text-xs hover:border-accent">
                        {product.title}
                      </Link>
                    ))}
                  </div>
                </Card>
              ))}
          </div>
        </section>
      )}

      {data.fresh.length > 0 && (
        <section>
          <SectionHeader title={t("home.fresh")} href="/catalog?sort=new" />
          <ProductGrid products={data.fresh} favorites={favorites} onFavorite={toggleFavorite} />
        </section>
      )}

      {data.discounted.length > 0 && (
        <section>
          <SectionHeader title={t("home.discounts")} href="/catalog?discounted=1" />
          <ProductGrid products={data.discounted} favorites={favorites} onFavorite={toggleFavorite} />
        </section>
      )}

      {data.recentlyViewed.length > 0 && (
        <section>
          <SectionHeader title={t("home.recent")} />
          <ProductGrid products={data.recentlyViewed} favorites={favorites} onFavorite={toggleFavorite} />
        </section>
      )}

      {data.sellers.length > 0 && (
        <section>
          <SectionHeader title={t("home.sellers")} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.sellers.map((seller) => (
              <Link key={seller.id} href={`/store/${seller.id}`} className="seller-tile rounded-2xl border border-white/[0.07] bg-card p-4 hover:border-accent/40">
                <div className="flex items-center gap-3">
                  {seller.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={seller.logoUrl} alt={seller.displayName} className="h-11 w-11 rounded-2xl object-cover" />
                  ) : (
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/10 text-lg font-bold text-accent">{seller.displayName.slice(0, 1).toUpperCase()}</span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{seller.displayName}</p>
                    <p className="mt-1 text-[11px] text-muted"><span className="text-amber-400">★ {Number(seller.ratingAvg).toFixed(1)}</span> · {seller.salesCount} {t("common.sales").toLowerCase()}</p>
                  </div>
                </div>
                {seller.about && <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted">{seller.about}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {!user && (
        <Card className="flex flex-col items-start gap-3 border-accent/15 bg-accent/[0.035]">
          <p className="text-sm font-medium">{t("cart.needAuth")}</p>
          <div className="flex flex-wrap gap-2">
            <Badge tone="pending">{t("app.testMode")}</Badge>
            <Badge>{t("ai.title")}</Badge>
          </div>
        </Card>
      )}

      {hasStoreContent && (
        <p className="text-center text-[11px] text-muted">{data.promotionNote}</p>
      )}
    </div>
  );
}
