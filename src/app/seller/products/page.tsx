"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Spinner } from "@/components/ui";

type SellerProduct = {
  id: number;
  title: string;
  status: string;
  priceCents: number;
  stock: number;
  salesCount: number;
  images: string[];
  categoryNameRu: string | null;
  deliveryPool: { total: number; used: number };
  ai: { status: string; explanation: string; violations: string[]; recommendations: string[]; model: string; confidence: string; improvedDescription: string | null } | null;
};

export default function SellerProductsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<SellerProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: SellerProduct[] }>("/seller?resource=products");
      setItems(res.items);
    } catch (e) {
      push(e instanceof Error ? e.message : "error", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.seller) void load();
    else setLoading(false);
  }, [user?.seller?.id]);

  const publish = async (id: number) => {
    setBusyId(id);
    try {
      await api(`/products/${id}`, { method: "POST", body: JSON.stringify({ action: "publish" }) });
      push(t("common.success"), "success");
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const retryAi = async (id: number) => {
    setBusyId(id);
    try {
      await api(`/products/${id}`, { method: "PATCH", body: JSON.stringify({ action: "retry_ai" }) });
      push(t("common.success"), "success");
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const archive = async (id: number) => {
    if (!window.confirm(t("common.confirm"))) return;
    setBusyId(id);
    try {
      await api(`/products?id=${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user?.seller) return <EmptyState title={t("seller.title")} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">{t("seller.products")}</h1>
        <Link href="/seller/products/new"><Button size="sm">+ {t("seller.newProduct")}</Button></Link>
      </div>

      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} action={<Link href="/seller/products/new"><Button>{t("seller.newProduct")}</Button></Link>} />
      ) : (
        <div className="space-y-3">
          {items.map((product) => (
            <Card key={product.id} className="space-y-3">
              <div className="flex gap-3">
                {product.images[0] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.images[0]} alt="" className="h-16 w-16 rounded-2xl object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <Link href={`/seller/products/${product.id}`} className="line-clamp-2 text-sm font-semibold hover:text-accent">{product.title}</Link>
                  <p className="text-[11px] text-muted">
                    {product.categoryNameRu} · {money(product.priceCents)} · {t("common.stock")}: {product.stock} · {t("common.sales")}: {product.salesCount}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone={product.status}>{t(`status.${product.status}`)}</Badge>
                    <Badge tone="pending">
                      {t("common.delivery")}: {product.deliveryPool.used}/{product.deliveryPool.total}
                    </Badge>
                  </div>
                </div>
              </div>

              {product.ai && (
                <div className="rounded-2xl border border-border bg-surface p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold">
                      {t("ai.title")}: {t(
                        product.ai.status === "approved"
                          ? "seller.aiApproved"
                          : product.ai.status === "needs_edit"
                            ? "seller.aiNeedsEdit"
                            : product.ai.status === "rejected"
                              ? "seller.aiRejected"
                              : "seller.aiNeedsReview",
                      )}
                    </p>
                    <span className="text-[10px] text-muted">
                      {product.ai.model} · {Math.round(Number(product.ai.confidence) * 100)}%
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{product.ai.explanation}</p>
                  {product.ai.violations.length > 0 && (
                    <ul className="ml-4 mt-1 list-disc text-[11px] text-muted">
                      {product.ai.violations.map((violation, index) => <li key={index}>{violation}</li>)}
                    </ul>
                  )}
                  {product.ai.recommendations.length > 0 && (
                    <ul className="ml-4 mt-1 list-disc text-[11px] text-accent">
                      {product.ai.recommendations.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Link href={`/seller/products/${product.id}`}><Button size="sm" variant="outline">{t("common.edit")}</Button></Link>
                <Button size="sm" variant="accent2" loading={busyId === product.id} onClick={() => void publish(product.id)}>{t("seller.publish")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === product.id} onClick={() => void retryAi(product.id)}>{t("seller.retryAi")}</Button>
                <Button size="sm" variant="danger" loading={busyId === product.id} onClick={() => void archive(product.id)}>{t("common.delete")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
