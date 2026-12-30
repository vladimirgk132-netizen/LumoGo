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
    <div className={cx("group flex flex-col overflow-hidden rounded-3xl border border-border bg-card", compact && "min-w-[210px]")}>
      <Link href={`/product/${product.id}`} className="relative block aspect-[4/3] overflow-hidden bg-surface">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt={product.title} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl text-muted">◆</div>
        )}
        {discount > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-accent2 px-2 py-0.5 text-[11px] font-semibold text-white">−{discount}%</span>
        )}
        {product.isPromoted && (
          <span className="absolute right-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-black">AD</span>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <Link href={`/product/${product.id}`} className="line-clamp-2 text-sm font-semibold leading-snug hover:text-accent">
          {product.title}
        </Link>
        <div className="flex items-center gap-2 text-[11px] text-muted">
          <span className="text-amber-400">★ {Number(product.ratingAvg).toFixed(1)}</span>
          <span>· {product.salesCount} {t("common.sales").toLowerCase()}</span>
        </div>
        <Link href={`/store/${product.sellerId}`} className="truncate text-[11px] text-muted hover:text-accent">
          {product.sellerName}
        </Link>
        <div className="mt-auto flex items-end justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-sm font-bold text-accent">{money(product.priceCents, product.currency)}</span>
            {discount > 0 && <span className="text-[11px] text-muted line-through">{money(product.oldPriceCents ?? 0, product.currency)}</span>}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => onFavorite?.(product)}
              className={cx("rounded-xl border border-border px-2 py-1.5 text-xs", favorite ? "text-accent2" : "text-muted")}
              aria-label={t("common.favorite")}
            >
              {favorite ? "❤️" : "🤍"}
            </button>
            <Button size="sm" loading={busy} onClick={handleAdd}>
              🛒
            </Button>
          </div>
        </div>
        <Badge tone="active" className="self-start">
          {t(deliveryKey[product.deliveryType] ?? "delivery.auto")}
        </Badge>
      </div>
    </div>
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
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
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
