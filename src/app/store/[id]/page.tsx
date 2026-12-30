"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useI18n } from "@/components/providers";
import { ProductGrid } from "@/components/product-card";
import { Badge, Card, EmptyState, Rating, Spinner } from "@/components/ui";
import type { CatalogProduct } from "@/server/products";

type StorePayload = {
  seller: { id: number; displayName: string; slug: string; about: string | null; logoUrl: string | null; bannerUrl: string | null; ratingAvg: string; ratingCount: number; salesCount: number; createdAt: string; status: string };
  products: CatalogProduct[];
  reviews: { id: number; rating: number; text: string | null; createdAt: string; authorName: string; productTitle: string | null }[];
};

export default function StorePage() {
  const params = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const [data, setData] = useState<StorePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<number[]>([]);

  useEffect(() => {
    setLoading(true);
    api<StorePayload>(`/sellers/${params.id}`)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "error"))
      .finally(() => setLoading(false));
    api<{ ids: number[] }>("/favorites")
      .then((res) => setFavorites(res.ids))
      .catch(() => setFavorites([]));
  }, [params.id]);

  const toggleFavorite = async (product: CatalogProduct) => {
    try {
      const res = await api<{ favorite: boolean }>(`/products/${product.id}`, { method: "POST", body: JSON.stringify({ action: "favorite" }) });
      setFavorites((prev) => (res.favorite ? [...prev, product.id] : prev.filter((id) => id !== product.id)));
    } catch {
      /* ignore */
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (error || !data) return <EmptyState title={t("common.error")} hint={error ?? undefined} />;

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden p-0">
        {data.seller.bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.seller.bannerUrl} alt={data.seller.displayName} className="h-36 w-full object-cover" />
        )}
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center gap-3">
            {data.seller.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={data.seller.logoUrl} alt={data.seller.displayName} className="h-14 w-14 rounded-2xl object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-bold">{data.seller.displayName}</h1>
              <p className="text-xs text-muted">
                ★ {Number(data.seller.ratingAvg).toFixed(1)} ({data.seller.ratingCount}) · {data.seller.salesCount} {t("common.sales").toLowerCase()} ·{" "}
                {new Date(data.seller.createdAt).getFullYear()}
              </p>
            </div>
            <Badge tone={data.seller.status === "approved" ? "approved" : "pending"}>{t(`status.${data.seller.status}`)}</Badge>
          </div>
          {data.seller.about && <p className="text-sm text-muted">{data.seller.about}</p>}
        </div>
      </Card>

      <section>
        <h2 className="mb-3 text-base font-semibold">{t("common.products")}</h2>
        <ProductGrid products={data.products} favorites={favorites} onFavorite={toggleFavorite} empty={<EmptyState title={t("common.empty")} />} />
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">{t("common.reviews")}</h2>
        {data.reviews.length === 0 ? (
          <EmptyState title={t("common.empty")} />
        ) : (
          <div className="space-y-2">
            {data.reviews.map((review) => (
              <Card key={review.id} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{review.authorName}</span>
                  <Rating value={review.rating} />
                </div>
                {review.text && <p className="text-xs text-muted">{review.text}</p>}
                {review.productTitle && <p className="text-[11px] text-muted">{review.productTitle}</p>}
                <p className="text-[10px] text-muted">{new Date(review.createdAt).toLocaleDateString(locale === "ru" ? "ru-RU" : "en-US")}</p>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

