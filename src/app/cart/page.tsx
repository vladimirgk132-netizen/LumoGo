"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, money, useAuth, useCart, useI18n, useToast } from "@/components/providers";
import { Button, Card, EmptyState, Input, Label, Spinner } from "@/components/ui";

type CartItem = {
  id: number;
  productId: number;
  title: string;
  variantName: string | null;
  image: string | null;
  unitPriceCents: number;
  quantity: number;
  available: number;
  totalCents: number;
  sellerName: string;
  sellerId: number;
};

export default function CartPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { items, refresh, setQuantity, remove } = useCart();
  const { push } = useToast();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [promo, setPromo] = useState("");
  const [discount, setDiscount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refresh().finally(() => setLoading(false));
  }, [refresh]);

  const subtotal = items.reduce((sum, item) => sum + item.totalCents, 0);
  const total = Math.max(0, subtotal - (discount ?? 0));

  const applyPromo = async () => {
    setBusy(true);
    try {
      const res = await api<{ discountCents: number }>("/promo", { method: "POST", body: JSON.stringify({ code: promo }) });
      setDiscount(res.discountCents);
      push(t("common.success"), "success");
    } catch (e) {
      setDiscount(null);
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const checkout = async () => {
    setBusy(true);
    try {
      const idempotencyKey = `checkout_${user?.id}_${Date.now()}`;
      const res = await api<{ orderId: number; orderNumber: string }>("/orders", {
        method: "POST",
        body: JSON.stringify({ promoCode: discount ? promo : undefined, idempotencyKey }),
      });
      push(`${t("order.created")}: ${res.orderNumber}`, "success");
      router.push(`/orders/${res.orderId}`);
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("cart.title")}</h1>

      {items.length === 0 ? (
        <EmptyState
          title={t("cart.empty")}
          action={
            <Link href="/catalog">
              <Button variant="outline">{t("nav.catalog")}</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <Card key={item.id} className="flex gap-3">
                {item.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.image} alt={item.title} className="h-20 w-20 rounded-2xl object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <Link href={`/product/${item.productId}`} className="line-clamp-2 text-sm font-semibold hover:text-accent">
                    {item.title}
                  </Link>
                  {item.variantName && <p className="text-xs text-muted">{item.variantName}</p>}
                  <Link href={`/store/${item.sellerId}`} className="text-[11px] text-muted hover:text-accent">
                    {item.sellerName}
                  </Link>
                  <div className="mt-2 flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => void setQuantity(item.id, item.quantity - 1)}>−</Button>
                    <span className="w-8 text-center text-sm">{item.quantity}</span>
                    <Button size="sm" variant="ghost" onClick={() => void setQuantity(item.id, Math.min(item.available, item.quantity + 1))}>+</Button>
                    <Button size="sm" variant="outline" onClick={() => void remove(item.id)}>{t("common.delete")}</Button>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-accent">{money(item.totalCents)}</p>
                  <p className="text-[11px] text-muted">{money(item.unitPriceCents)}</p>
                </div>
              </Card>
            ))}
          </div>

          <Card className="space-y-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label>{t("cart.promo")}</Label>
                <Input value={promo} onChange={(event) => setPromo(event.target.value.toUpperCase())} placeholder="LUMO10" />
              </div>
              <Button loading={busy} onClick={() => void applyPromo()}>{t("cart.promoApply")}</Button>
            </div>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-muted">
                <span>{t("cart.subtotal")}</span>
                <span>{money(subtotal)}</span>
              </div>
              {discount ? (
                <div className="flex justify-between text-accent">
                  <span>{t("cart.discount")}</span>
                  <span>−{money(discount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-base font-semibold">
                <span>{t("common.total")}</span>
                <span>{money(total)}</span>
              </div>
            </div>
            {user ? (
              <Button className="w-full" loading={busy} onClick={() => void checkout()}>
                {t("cart.checkout")}
              </Button>
            ) : (
              <p className="rounded-2xl border border-border bg-surface px-3 py-2 text-xs text-muted">{t("cart.needAuth")}</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
