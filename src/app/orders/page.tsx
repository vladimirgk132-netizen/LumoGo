"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, money, useAuth, useI18n } from "@/components/providers";
import { Badge, Button, EmptyState, Spinner } from "@/components/ui";

type OrderRow = {
  id: number;
  orderNumber: string;
  status: string;
  totalCents: number;
  subtotalCents: number;
  discountCents: number;
  createdAt: string;
  items: { id: number; productTitle: string; variantName: string | null; productImage: string | null; quantity: number; totalCents: number; status: string; deliveryType: string }[];
};

const STATUSES: string[] = [
  "status.awaiting_payment",
  "status.paid_test",
  "status.processing",
  "status.awaiting_confirmation",
  "status.completed",
  "status.disputed",
  "status.cancelled",
  "status.refunded",
];

export default function OrdersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("");

  useEffect(() => {
    if (!user) return setLoading(false);
    api<{ items: OrderRow[] }>("/orders?limit=50")
      .then((res) => setOrders(res.items))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [user?.id]);

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user)
    return <EmptyState title={t("cart.needAuth")} action={<Link href="/profile"><Button>{t("auth.login")}</Button></Link>} />;

  const visible = filter ? orders.filter((order) => order.status === filter) : orders;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("profile.orders")}</h1>

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => setFilter("")}
          className={`rounded-2xl border px-3 py-1.5 text-xs ${filter === "" ? "border-accent text-accent" : "border-border text-muted"}`}
        >
          {t("common.all")}
        </button>
        {STATUSES.map((status) => (
          <button
            key={status}
            onClick={() => setFilter(STATUS_VALUE[status])}
            className={`shrink-0 rounded-2xl border px-3 py-1.5 text-xs ${filter === STATUS_VALUE[status] ? "border-accent text-accent" : "border-border text-muted"}`}
          >
            {t(status)}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState title={t("common.empty")} hint={t("profile.orders")} />
      ) : (
        <div className="space-y-3">
          {visible.map((order) => (
            <Link key={order.id} href={`/orders/${order.id}`} className="block rounded-3xl border border-border bg-card p-4 hover:border-accent">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{order.orderNumber}</p>
                  <p className="text-[11px] text-muted">{new Date(order.createdAt).toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-accent">{money(order.totalCents)}</p>
                  <Badge tone={order.status}>{t(`status.${order.status}` )}</Badge>
                </div>
              </div>
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {order.items.slice(0, 4).map((item) => (
                  <div key={item.id} className="flex min-w-[160px] items-center gap-2 rounded-2xl bg-surface p-2">
                    {item.productImage && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.productImage} alt="" className="h-9 w-9 rounded-xl object-cover" />
                    )}
                    <span className="line-clamp-2 text-[11px]">{item.productTitle}</span>
                  </div>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const STATUS_VALUE: Record<string, string> = {
  "status.awaiting_payment": "awaiting_payment",
  "status.paid_test": "paid_test",
  "status.processing": "processing",
  "status.awaiting_confirmation": "awaiting_confirmation",
  "status.completed": "completed",
  "status.disputed": "disputed",
  "status.cancelled": "cancelled",
  "status.refunded": "refunded",
  "status.draft": "draft",
  "status.pending": "pending",
  "status.needs_edit": "needs_edit",
  "status.approved": "approved",
  "status.rejected": "rejected",
  "status.hidden": "hidden",
  "status.archived": "archived",
  "status.active": "active",
  "status.blocked": "blocked",
  "status.limited": "limited",
};
