"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useAuth, useI18n } from "@/components/providers";
import { ProductGrid } from "@/components/product-card";
import { Button, EmptyState, Spinner } from "@/components/ui";
import type { CatalogProduct } from "@/server/products";

export default function FavoritesPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [items, setItems] = useState<CatalogProduct[]>([]);
  const [ids, setIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: CatalogProduct[]; ids: number[] }>("/favorites");
      setItems(res.items);
      setIds(res.ids);
    } catch {
      setItems([]);
      setIds([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void load();
    else setLoading(false);
  }, [user?.id]);

  const toggle = async (product: CatalogProduct) => {
    try {
      const res = await api<{ favorite: boolean }>(`/products/${product.id}`, { method: "POST", body: JSON.stringify({ action: "favorite" }) });
      setIds((prev) => (res.favorite ? [...prev, product.id] : prev.filter((id) => id !== product.id)));
      setItems((prev) => (res.favorite ? prev : prev.filter((item) => item.id !== product.id)));
    } catch {
      /* ignore */
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user)
    return (
      <EmptyState
        title={t("cart.needAuth")}
        action={
          <Link href="/profile">
            <Button>{t("auth.login")}</Button>
          </Link>
        }
      />
    );

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("nav.favorites")}</h1>
      <ProductGrid products={items} favorites={ids} onFavorite={toggle} empty={<EmptyState title={t("common.empty")} />} />
    </div>
  );
}
