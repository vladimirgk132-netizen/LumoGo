"use client";

import { useCallback, useEffect, useState } from "react";
import { api, useAuth, useI18n } from "@/components/providers";
import { ProductGrid } from "@/components/product-card";
import { Button, Card, EmptyState, Input, Label, Select, Spinner } from "@/components/ui";
import type { CatalogProduct } from "@/server/products";

type CategoryNode = { id: number; parentId: number | null; slug: string; nameRu: string; nameEn: string; icon: string | null; children: CategoryNode[] };

export default function CatalogPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [filters, setFilters] = useState(() => {
    if (typeof window === "undefined") {
      return { q: "", categoryId: "", sort: "popular", minPrice: "", maxPrice: "", deliveryType: "", inStock: false, discounted: false, minSellerRating: "" };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      q: params.get("q") ?? "",
      categoryId: params.get("categoryId") ?? "",
      sort: params.get("sort") ?? "popular",
      minPrice: "",
      maxPrice: "",
      deliveryType: "",
      inStock: false,
      discounted: params.get("discounted") === "1",
      minSellerRating: "",
    };
  });

  useEffect(() => {
    api<{ categories: CategoryNode[] }>("/categories")
      .then((res) => setCategories(res.categories))
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(
    async (targetPage = 1) => {
      setLoading(true);
      setError(null);
      try {
        const query = new URLSearchParams();
        if (filters.q) query.set("q", filters.q);
        if (filters.categoryId) query.set("categoryId", filters.categoryId);
        if (filters.sort) query.set("sort", filters.sort);
        if (filters.minPrice) query.set("minPrice", String(Math.round(Number(filters.minPrice) * 100)));
        if (filters.maxPrice) query.set("maxPrice", String(Math.round(Number(filters.maxPrice) * 100)));
        if (filters.deliveryType) query.set("deliveryType", filters.deliveryType);
        if (filters.inStock) query.set("inStock", "1");
        if (filters.discounted) query.set("discounted", "1");
        if (filters.minSellerRating) query.set("minSellerRating", filters.minSellerRating);
        query.set("page", String(targetPage));
        query.set("limit", "12");
        const res = await api<{ items: CatalogProduct[]; pages: number }>(`/products?${query.toString()}`);
        setProducts((prev) => (targetPage === 1 ? res.items : [...prev, ...res.items]));
        setPages(res.pages);
        setPage(targetPage);
      } catch (e) {
        setError(e instanceof Error ? e.message : "error");
      } finally {
        setLoading(false);
      }
    },
    [filters],
  );

  useEffect(() => {
    void load(1);
  }, [filters.categoryId, filters.sort, filters.discounted, filters.deliveryType]);

  useEffect(() => {
    if (!user) return setFavorites([]);
    api<{ ids: number[] }>("/favorites")
      .then((res) => setFavorites(res.ids))
      .catch(() => setFavorites([]));
  }, [user?.id]);

  const toggleFavorite = async (product: CatalogProduct) => {
    try {
      const res = await api<{ favorite: boolean }>(`/products/${product.id}`, { method: "POST", body: JSON.stringify({ action: "favorite" }) });
      setFavorites((prev) => (res.favorite ? [...prev, product.id] : prev.filter((id) => id !== product.id)));
    } catch {
      /* ignore */
    }
  };

  const flatCategories = categories.flatMap((root) => [root, ...root.children]);
  const sortOptions: { value: string; label: string }[] = [
    { value: "popular", label: t("common.sortPopular") },
    { value: "price_asc", label: t("common.sortPriceAsc") },
    { value: "price_desc", label: t("common.sortPriceDesc") },
    { value: "rating", label: t("common.sortRating") },
    { value: "new", label: t("common.sortNew") },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("nav.catalog")}</h1>

      <Card className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void load(1);
          }}
        >
          <Input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder={t("common.search")} />
          <Button type="submit">{t("common.apply")}</Button>
        </form>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>{t("common.categories")}</Label>
            <Select value={filters.categoryId} onChange={(event) => setFilters({ ...filters, categoryId: event.target.value })}>
              <option value="">{t("common.all")}</option>
              {flatCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.parentId ? "— " : ""}
                  {locale === "ru" ? category.nameRu : category.nameEn}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("common.sort")}</Label>
            <Select value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value })}>
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{`${t("common.price")} ${t("common.from")}`}</Label>
            <Input value={filters.minPrice} inputMode="decimal" onChange={(event) => setFilters({ ...filters, minPrice: event.target.value })} />
          </div>
          <div>
            <Label>{`${t("common.price")} ${t("common.to")}`}</Label>
            <Input value={filters.maxPrice} inputMode="decimal" onChange={(event) => setFilters({ ...filters, maxPrice: event.target.value })} />
          </div>
          <div>
            <Label>{t("common.delivery")}</Label>
            <Select value={filters.deliveryType} onChange={(event) => setFilters({ ...filters, deliveryType: event.target.value })}>
              <option value="">{t("common.all")}</option>
              <option value="auto">{t("delivery.auto")}</option>
              <option value="manual">{t("delivery.manual")}</option>
              <option value="file">{t("delivery.file")}</option>
              <option value="code">{t("delivery.code")}</option>
              <option value="service">{t("delivery.service")}</option>
            </Select>
          </div>
          <div>
            <Label>{t("product.sellerRating")}</Label>
            <Select value={filters.minSellerRating} onChange={(event) => setFilters({ ...filters, minSellerRating: event.target.value })}>
              <option value="">{t("common.all")}</option>
              <option value="4.5">4.5+</option>
              <option value="4">4.0+</option>
              <option value="3">3.0+</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={filters.inStock} onChange={(event) => setFilters({ ...filters, inStock: event.target.checked })} />
            {t("common.stock")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={filters.discounted} onChange={(event) => setFilters({ ...filters, discounted: event.target.checked })} />
            {t("home.discounts")}
          </label>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setFilters({ q: "", categoryId: "", sort: "popular", minPrice: "", maxPrice: "", deliveryType: "", inStock: false, discounted: false, minSellerRating: "" })
            }
          >
            {t("common.reset")}
          </Button>
        </div>
      </Card>

      {loading && page === 1 ? (
        <Spinner label={t("common.loading")} />
      ) : error ? (
        <EmptyState title={t("common.error")} hint={error} action={<Button onClick={() => void load(1)}>{t("common.retry")}</Button>} />
      ) : products.length === 0 ? (
        <EmptyState title={t("common.empty")} hint={t("common.search")} />
      ) : (
        <>
          <ProductGrid products={products} favorites={favorites} onFavorite={toggleFavorite} />
          {page < pages && (
            <div className="flex justify-center">
              <Button variant="outline" loading={loading} onClick={() => void load(page + 1)}>
                {t("common.loadMore")}
              </Button>
            </div>
          )}
        </>
      )}
      <span className="hidden">{t("common.filters" )}</span>
    </div>
  );
}
