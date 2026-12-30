"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, money, useAuth, useCart, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Label, Rating, Select, Spinner, Textarea, cx } from "@/components/ui";

type ProductDetail = {
  id: number;
  title: string;
  shortDescription: string | null;
  description: string;
  attributes: Record<string, string>;
  deliveryType: string;
  priceCents: number;
  oldPriceCents: number | null;
  currency: string;
  stock: number;
  status: string;
  salesCount: number;
  ratingAvg: string;
  ratingCount: number;
  saleTerms: string | null;
  createdAt: string;
  images: string[];
  variants: { id: number; name: string; description: string | null; priceCents: number; oldPriceCents: number | null; stock: number }[];
  isFavorite: boolean;
  category: { id: number; slug: string; nameRu: string; nameEn: string } | null;
  seller: { id: number; displayName: string; slug: string; about: string | null; logoUrl: string | null; ratingAvg: string; ratingCount: number; salesCount: number; createdAt: string } | null;
  reviews: { id: number; rating: number; text: string | null; sellerReply: string | null; createdAt: string; authorName: string }[];
};

const deliveryKey: Record<string, string> = {
  auto: "delivery.auto",
  manual: "delivery.manual",
  file: "delivery.file",
  code: "delivery.code",
  service: "delivery.service",
};

export default function ProductPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { add } = useCart();
  const { push } = useToast();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [variantId, setVariantId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const detail = await api<ProductDetail>(`/products/${params.id}`);
      setProduct(detail);
      const viewed = new Set<string>((localStorage.getItem("lumogo_viewed") ?? "").split(",").filter(Boolean));
      viewed.add(String(detail.id));
      localStorage.setItem("lumogo_viewed", [...viewed].slice(-12).join(","));
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [params.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (error || !product) return <EmptyState title={t("common.error")} hint={error ?? undefined} />;

  const selectedVariant = product.variants.find((v) => v.id === variantId) ?? null;
  const price = selectedVariant ? selectedVariant.priceCents : product.priceCents;
  const oldPrice = selectedVariant ? selectedVariant.oldPriceCents : product.oldPriceCents;
  const stock = selectedVariant ? selectedVariant.stock : product.stock;
  const discount = oldPrice && oldPrice > price ? Math.round(100 - (price / oldPrice) * 100) : 0;

  const handleAdd = async (checkoutAfter?: boolean) => {
    setBusy(true);
    try {
      await add(product.id, variantId, quantity);
      push(t("product.addedToCart"), "success");
      if (checkoutAfter) router.push("/cart");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      const res = await api<{ favorite: boolean }>(`/products/${product.id}`, { method: "POST", body: JSON.stringify({ action: "favorite" }) });
      setProduct({ ...product, isFavorite: res.favorite });
      push(res.favorite ? t("product.addedToFavorites") : t("product.removedFromFavorites"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    }
  };

  const submitReport = async () => {
    try {
      await api(`/products/${product.id}`, { method: "POST", body: JSON.stringify({ action: "report", reason: reportReason }) });
      setReportOpen(false);
      setReportReason("");
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    }
  };

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (navigator.share) await navigator.share({ title: product.title, url }).catch(() => undefined);
    else await navigator.clipboard.writeText(url).catch(() => undefined);
    push(t("common.success"), "success");
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <div className="overflow-hidden rounded-3xl border border-border bg-surface">
            {product.images.length ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.images[activeImage]} alt={product.title} className="aspect-[4/3] w-full object-cover" />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center text-4xl text-muted">◆</div>
            )}
          </div>
          {product.images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {product.images.map((image, index) => (
                <button
                  key={image}
                  onClick={() => setActiveImage(index)}
                  className={cx("h-16 w-16 overflow-hidden rounded-2xl border", index === activeImage ? "border-accent" : "border-border")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="active">{t(deliveryKey[product.deliveryType] ?? "delivery.auto")}</Badge>
            {product.category && (
              <Link href={`/catalog?categoryId=${product.category.id}`} className="text-xs text-accent hover:underline">
                {locale === "ru" ? product.category.nameRu : product.category.nameEn}
              </Link>
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">{product.title}</h1>
          {product.shortDescription && <p className="text-sm text-muted">{product.shortDescription}</p>}
          <div className="flex items-center gap-3 text-xs text-muted">
            <Rating value={product.ratingAvg} count={product.ratingCount} />
            <span>{product.salesCount} {t("common.sales").toLowerCase()}</span>
            <span>{t("common.stock")}: {stock}</span>
          </div>

          <Card className="space-y-3">
            <div className="flex items-end gap-3">
              <span className="text-2xl font-bold text-accent">{money(price, product.currency)}</span>
              {discount > 0 && (
                <>
                  <span className="text-sm text-muted line-through">{money(oldPrice ?? 0, product.currency)}</span>
                  <Badge tone="disputed">−{discount}%</Badge>
                </>
              )}
            </div>

            {product.variants.length > 0 && (
              <div>
                <Label>{t("product.variants")}</Label>
                <Select value={variantId ?? ""} onChange={(event) => setVariantId(Number(event.target.value))}>
                  <option value="">—</option>
                  {product.variants.map((variant) => (
                    <option key={variant.id} value={variant.id} disabled={variant.stock <= 0}>
                      {variant.name} — {money(variant.priceCents, product.currency)} ({variant.stock})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <Label>{t("common.qty")}</Label>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setQuantity((q) => Math.max(1, q - 1))}>−</Button>
                <span className="w-8 text-center text-sm">{quantity}</span>
                <Button variant="ghost" size="sm" onClick={() => setQuantity((q) => Math.min(stock || 1, q + 1))}>+</Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button loading={busy} onClick={() => void handleAdd(true)}>{t("common.buy")}</Button>
              <Button variant="ghost" loading={busy} onClick={() => void handleAdd(false)}>{t("common.addToCart")}</Button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button size="sm" variant="outline" onClick={() => void toggleFavorite()}>
                {product.isFavorite ? "❤️" : "🤍"} {t("common.favorite")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void share()}>🔗 {t("common.share")}</Button>
              <Button size="sm" variant="outline" onClick={() => setReportOpen(true)}>🚩 {t("common.report")}</Button>
            </div>
          </Card>

          {product.seller && (
            <Card className="space-y-2">
              <div className="flex items-center gap-3">
                {product.seller.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.seller.logoUrl} alt={product.seller.displayName} className="h-10 w-10 rounded-2xl object-cover" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{product.seller.displayName}</p>
                  <p className="text-[11px] text-muted">
                    {t("product.sellerRating")}: ★ {Number(product.seller.ratingAvg).toFixed(1)} ({product.seller.ratingCount})
                  </p>
                </div>
              </div>
              {product.seller.about && <p className="line-clamp-3 text-xs text-muted">{product.seller.about}</p>}
              <Link href={`/store/${product.seller.id}`} className="inline-block text-xs font-medium text-accent hover:underline">
                {t("product.viewStore")} →
              </Link>
            </Card>
          )}
        </div>
      </div>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold">{t("common.description")}</h2>
        <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{product.description || "—"}</p>
        {Object.keys(product.attributes).length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t("common.attributes")}</h3>
            <dl className="grid gap-2 sm:grid-cols-2">
              {Object.entries(product.attributes).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-3 rounded-2xl bg-surface px-3 py-2 text-xs">
                  <dt className="text-muted">{key}</dt>
                  <dd className="text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        <p className="text-[11px] text-muted">
          {t("product.publishDate")}: {new Date(product.createdAt).toLocaleDateString(locale === "ru" ? "ru-RU" : "en-US")}
        </p>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-base font-semibold">{t("common.reviews")}</h2>
        {product.reviews.length === 0 ? (
          <EmptyState title={t("common.empty")} />
        ) : (
          <div className="space-y-3">
            {product.reviews.map((review) => (
              <div key={review.id} className="rounded-2xl border border-border bg-surface p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{review.authorName}</span>
                  <Rating value={review.rating} />
                </div>
                {review.text && <p className="mt-1 text-xs text-muted">{review.text}</p>}
                {review.sellerReply && (
                  <p className="mt-2 rounded-2xl bg-card p-2 text-xs text-accent">↩ {review.sellerReply}</p>
                )}
                <p className="mt-1 text-[10px] text-muted">{new Date(review.createdAt).toLocaleDateString()}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setReportOpen(false)}>
          <Card className="w-full max-w-sm space-y-3" >
            <h3 className="text-base font-semibold">{t("common.report")}</h3>
            <Textarea rows={4} value={reportReason} onChange={(event) => setReportReason(event.target.value)} placeholder={t("dispute.description")} />
            <div className="flex gap-2">
              <Button onClick={() => void submitReport()}>{t("common.confirm")}</Button>
              <Button variant="ghost" onClick={() => setReportOpen(false)}>{t("common.cancel")}</Button>
            </div>
          </Card>
        </div>
      )}

      {!user && <p className="text-center text-xs text-muted">{t("cart.needAuth")}</p>}
    </div>
  );
}
