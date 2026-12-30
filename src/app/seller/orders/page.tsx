"use client";

import { useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Spinner, Textarea } from "@/components/ui";

type SellerOrder = {
  id: number;
  orderId: number;
  orderNumber: string;
  productTitle: string;
  variantName: string | null;
  quantity: number;
  totalCents: number;
  unitPriceCents: number;
  commissionCents: number;
  sellerEarningsCents: number;
  status: string;
  orderStatus: string;
  deliveryType: string;
  deliveryContent: string | null;
  deliveryFileToken: string | null;
  buyerName: string;
  buyerUsername: string | null;
  placedAt: string;
};

export default function SellerOrdersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [delivery, setDelivery] = useState<Record<number, { content: string; fileUrl: string }>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: SellerOrder[] }>("/seller?resource=orders&limit=50");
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

  const deliver = async (item: SellerOrder) => {
    setBusyId(item.id);
    try {
      await api("/seller?resource=orders", {
        method: "POST",
        body: JSON.stringify({
          action: "deliver",
          orderItemId: item.id,
          content: delivery[item.id]?.content ?? "",
          fileUrl: delivery[item.id]?.fileUrl || undefined,
        }),
      });
      push(t("common.success"), "success");
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const complete = async (item: SellerOrder) => {
    setBusyId(item.id);
    try {
      await api("/seller?resource=orders", { method: "PATCH", body: JSON.stringify({ orderId: item.orderId }) });
      push(t("common.success"), "success");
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
      <h1 className="text-xl font-bold tracking-tight">{t("seller.orders")}</h1>
      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{item.productTitle}</p>
                  <p className="text-[11px] text-muted">
                    {item.orderNumber} · {item.quantity} × {money(Math.round(item.totalCents / Math.max(1, item.quantity)))} · {item.buyerName}
                    {item.buyerUsername ? ` (@${item.buyerUsername})` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-accent">{money(item.totalCents)}</p>
                  <p className="text-[10px] text-muted">
                    {t("seller.commission")}: {money(item.commissionCents)} · {t("seller.earnings")}: {money(item.sellerEarningsCents)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Badge tone={item.status}>{t(`status.${item.status}`)}</Badge>
                <Badge tone="pending">{t(`delivery.${item.deliveryType}`)}</Badge>
                <Badge>{item.placedAt ? new Date(item.placedAt).toLocaleString() : ""}</Badge>
              </div>
              {(item.deliveryContent || item.deliveryFileToken) && (
                <div className="rounded-2xl bg-surface p-2">
                  <p className="text-[10px] text-muted">{t("order.delivery")}</p>
                  {item.deliveryContent && <p className="break-all font-mono text-xs text-accent">{item.deliveryContent}</p>}
                  {item.deliveryFileToken && (
                    <a href={`/api/v1/files/${item.deliveryFileToken}`} target="_blank" rel="noreferrer" className="text-xs text-accent">
                      ⬇ {t("order.download")}
                    </a>
                  )}
                </div>
              )}
              {item.status !== "completed" && (
                <div className="space-y-2">
                  <Textarea
                    rows={2}
                    value={delivery[item.id]?.content ?? ""}
                    placeholder={t("seller.deliveryContent")}
                    onChange={(event) => setDelivery({ ...delivery, [item.id]: { content: event.target.value, fileUrl: delivery[item.id]?.fileUrl ?? "" } })}
                  />
                  <Input
                    value={delivery[item.id]?.fileUrl ?? ""}
                    placeholder={t("seller.deliveryFileUrl")}
                    onChange={(event) => setDelivery({ ...delivery, [item.id]: { content: delivery[item.id]?.content ?? "", fileUrl: event.target.value } })}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" loading={busyId === item.id} onClick={() => void deliver(item)}>{t("seller.deliver")}</Button>
                    <Button size="sm" variant="outline" loading={busyId === item.id} onClick={() => void complete(item)}>{t("common.confirm")}</Button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
