"use client";

import Link from "next/link";
import { useState } from "react";
import { money, useCart, useI18n, useToast } from "@/components/providers";
import { Badge, Button, cx } from "@/components/ui";
import type { CatalogProduct } from "@/server/products";
import type { TranslationKey } from "@/lib/i18n";

const deliveryKey: Record<string, TranslationKey> = {
  auto: "delivery.auto",
  manual: "delivery.manual",
  file: "delivery.file",
  code: "delivery.code",
  service: "delivery.service",
};

export function ProductCard({
  product,
  onFavorite,
  favorite,
  compact,
}: {
  product: CatalogProduct;
  onFavorite?: (product: CatalogProduct) => void;
  favorite?: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const { add } = useCart();
  const { push } = useToast();
  const [busy, setBusy] = useState(false);
  const discount = product.oldPriceCents && product.oldPriceCents > product.priceCents
    ? Math.round(100 - (product.priceCents / product.oldPriceCents) * 100)
    : 0;

  const handleAdd = async () => {
    setBusy(true);
    try {
      await add(product.id, null, 1);
      push(t("product.addedToCart"), "success");
    } catch (error) {
      push(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={cx("product-card group flex min-w-0 flex-col overflow-hidden rounded-[1.35rem] border border-white/[0.075] bg-card transition duration-200 hover:-translate-y-0.5 hover:border-accent/30", compact && "min-w-[220px]")}>
      <Link href={`/product/${product.id}`} className="relative block aspect-[1.35/1] overflow-hidden bg-surface">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        ) : (
          <div className="product-placeholder flex h-full w-full items-center justify-center">
            <span className="text-4xl font-light text-accent/70">◇</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
        {discount > 0 && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-accent2 px-2.5 py-1 text-[10px] font-bold text-white">−{discount}%</span>
        )}
        {product.isPromoted && (
          <span className="absolute right-2.5 top-2.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[9px] font-bold tracking-wider text-white">PROMO</span>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-2.5 p-3 sm:p-3.5">
        <Link href={`/product/${product.id}`} className="line-clamp-2 min-h-10 text-[13px] font-semibold leading-5 transition hover:text-accent">
          {product.title}
        </Link>
        <div className="flex min-w-0 items-center gap-2 text-[10px] text-muted">
          <span className="shrink-0 text-amber-400">★ {Number(product.ratingAvg).toFixed(1)}</span>
          <span className="truncate">· {product.salesCount} {t("common.sales").toLowerCase()}</span>
        </div>
        <Link href={`/store/${product.sellerId}`} className="truncate text-[10px] text-muted transition hover:text-accent">
          {product.sellerName}
        </Link>
        <div className="mt-auto flex items-end justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-bold tracking-tight text-accent">{money(product.priceCents, product.currency)}</span>
            {discount > 0 && <span className="text-[10px] text-muted line-through">{money(product.oldPriceCents ?? 0, product.currency)}</span>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => onFavorite?.(product)}
              className={cx("flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface text-sm transition hover:border-accent/40", favorite ? "text-accent2" : "text-muted")}
              aria-label={t("common.favorite")}
            >
              {favorite ? "♥" : "♡"}
            </button>
            <Button size="sm" loading={busy} onClick={handleAdd} className="h-8 rounded-xl px-2.5">
              <span aria-hidden="true">＋</span>
              <span className="sr-only">{t("common.addToCart")}</span>
            </Button>
          </div>
        </div>
        <Badge tone="active" className="self-start !px-2 !py-0.5 !text-[9px]">
          {t(deliveryKey[product.deliveryType] ?? "delivery.auto")}
        </Badge>
      </div>
    </article>
  );
}

export function ProductGrid({
  products,
  favorites,
  onFavorite,
  empty,
}: {
  products: CatalogProduct[];
  favorites?: number[];
  onFavorite?: (product: CatalogProduct) => void;
  empty?: React.ReactNode;
}) {
  if (!products.length && empty) return <>{empty}</>;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          favorite={favorites?.includes(product.id)}
          onFavorite={onFavorite}
        />
      ))}
    </div>
  );
}
