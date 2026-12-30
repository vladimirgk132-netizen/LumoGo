"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner, Textarea } from "@/components/ui";
import { DISPUTE_REASONS } from "@/lib/i18n";

type OrderDetail = {
  order: { id: number; orderNumber: string; status: string; subtotalCents: number; discountCents: number; totalCents: number; commissionRate: string; commissionCents: number; sellerEarningsCents: number; createdAt: string; paidAt: string | null; completedAt: string | null };
  items: { id: number; productId: number | null; productTitle: string; variantName: string | null; productImage: string | null; quantity: number; unitPriceCents: number; totalCents: number; status: string; deliveryType: string; deliveryContent: string | null; deliveryFileToken: string | null; hasReview: boolean }[];
  events: { id: number; type: string; message: string | null; createdAt: string }[];
  payments: { id: number; amountCents: number; status: string; provider: string; testMode: boolean; createdAt: string }[];
  dispute: { id: number; reason: string; description: string; status: string; resolution: string | null; resolutionNote: string | null } | null;
  disputeMessages: { id: number; authorRole: string; message: string; createdAt: string }[];
};

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { t } = useI18n();
  const { user, refreshUnread } = useAuth();
  const { push } = useToast();
  const [data, setData] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [reviewItem, setReviewItem] = useState<number | null>(null);
  const [dispute, setDispute] = useState({ reason: "not_received", description: "", evidenceUrl: "" });
  const [review, setReview] = useState({ rating: 5, text: "" });
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const detail = await api<OrderDetail>(`/orders/${params.id}`);
      setData(detail);
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api(`/orders/${params.id}`, { method: "POST", body: JSON.stringify(body) });
      push(t("common.success"), "success");
      await load();
      refreshUnread();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    setBusy(true);
    try {
      const created = await api<{ transactionId: number }>("/payments", {
        method: "POST",
        body: JSON.stringify({ action: "create", orderId: Number(params.id) }),
      });
      await api("/payments", { method: "POST", body: JSON.stringify({ action: "confirm", transactionId: created.transactionId }) });
      push(t("common.success"), "success");
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async () => {
    if (!reviewItem) return;
    setBusy(true);
    try {
      await api("/reviews", { method: "POST", body: JSON.stringify({ orderItemId: reviewItem, rating: review.rating, text: review.text }) });
      push(t("order.reviewed"), "success");
      setReviewItem(null);
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (error || !data) return <EmptyState title={t("common.error")} hint={error ?? undefined} />;
  const { order, items, events, payments, dispute: disputeData } = data;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">{order.orderNumber}</h1>
          <p className="text-[11px] text-muted">{new Date(order.createdAt).toLocaleString()}</p>
        </div>
        <Badge tone={order.status}>{t(`status.${order.status}` )}</Badge>
      </div>

      <Card className="space-y-2">
        <div className="flex justify-between text-sm text-muted"><span>{t("cart.subtotal")}</span><span>{money(order.subtotalCents)}</span></div>
        {order.discountCents > 0 && (
          <div className="flex justify-between text-sm text-accent"><span>{t("cart.discount")}</span><span>−{money(order.discountCents)}</span></div>
        )}
        <div className="flex justify-between text-base font-semibold"><span>{t("common.total")}</span><span>{money(order.totalCents)}</span></div>
        <div className="flex justify-between text-[11px] text-muted">
          <span>{t("seller.commission")} ({order.commissionRate}%)</span>
          <span>{money(order.commissionCents)} · {t("seller.earnings")} {money(order.sellerEarningsCents)}</span>
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        {order.status === "awaiting_payment" && (
          <>
            <Button loading={busy} onClick={() => void pay()}>{t("order.payTest")}</Button>
            <Button variant="ghost" loading={busy} onClick={() => void act({ action: "cancel" })}>{t("order.cancel")}</Button>
          </>
        )}
        {["awaiting_confirmation", "paid_test", "processing"].includes(order.status) && (
          <Button loading={busy} onClick={() => void act({ action: "confirm" })}>{t("order.confirmDelivery")}</Button>
        )}
        {["paid_test", "processing", "awaiting_confirmation", "completed"].includes(order.status) && !disputeData && (
          <Button variant="accent2" onClick={() => setDisputeOpen((prev) => !prev)}>{t("order.openDispute")}</Button>
        )}
      </div>

      {disputeOpen && !disputeData && (
        <Card className="space-y-3">
          <div>
            <Label>{t("dispute.reason")}</Label>
            <Select value={dispute.reason} onChange={(event) => setDispute({ ...dispute, reason: event.target.value })}>
              {DISPUTE_REASONS.map((reason) => (
                <option key={reason.value} value={reason.value}>{t(reason.key)}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("dispute.description")}</Label>
            <Textarea rows={4} value={dispute.description} onChange={(event) => setDispute({ ...dispute, description: event.target.value })} />
          </div>
          <div>
            <Label>{t("dispute.evidence")}</Label>
            <Input value={dispute.evidenceUrl} onChange={(event) => setDispute({ ...dispute, evidenceUrl: event.target.value })} placeholder="https://" />
          </div>
          <Button loading={busy} onClick={() => void act({ action: "dispute", ...dispute })}>{t("order.openDispute")}</Button>
        </Card>
      )}

      {disputeData && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{t("order.dispute")} #{disputeData.id}</h2>
            <Badge tone={disputeData.status === "resolved" ? "approved" : "pending"}>{disputeData.status}</Badge>
          </div>
          <p className="text-xs text-muted">{t(`dispute.reason${disputeData.reason.split("_").map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join("")}`)}</p>
          <p className="text-sm">{disputeData.description}</p>
          {disputeData.resolutionNote && <p className="rounded-2xl bg-surface p-2 text-xs text-accent">{disputeData.resolutionNote}</p>}
          <div className="space-y-2">
            {data.disputeMessages.map((msg) => (
              <div key={msg.id} className="rounded-2xl bg-surface p-2 text-xs">
                <span className="font-medium text-accent">{msg.authorRole}</span>: {msg.message}
              </div>
            ))}
          </div>
          {disputeData.status !== "resolved" && (
            <div className="flex gap-2">
              <Input value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t("support.message")} />
              <Button loading={busy} onClick={() => void act({ action: "dispute_message", message }).then(() => setMessage(""))}>{t("support.send")}</Button>
            </div>
          )}
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("order.items")}</h2>
        {items.map((item) => (
          <div key={item.id} className="rounded-2xl border border-border bg-surface p-3">
            <div className="flex gap-3">
              {item.productImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.productImage} alt="" className="h-14 w-14 rounded-xl object-cover" />
              )}
              <div className="min-w-0 flex-1">
                {item.productId ? (
                  <Link href={`/product/${item.productId}`} className="line-clamp-2 text-sm font-medium hover:text-accent">{item.productTitle}</Link>
                ) : (
                  <p className="text-sm font-medium">{item.productTitle}</p>
                )}
                <p className="text-[11px] text-muted">
                  {item.variantName ? `${item.variantName} · ` : ""}
                  {item.quantity} × {money(item.unitPriceCents)}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone={item.status}>{t(`status.${item.status}` )}</Badge>
                  <Badge tone="active">{t(`delivery.${item.deliveryType}` )}</Badge>
                </div>
              </div>
              <span className="text-sm font-bold">{money(item.totalCents)}</span>
            </div>
            {(item.deliveryContent || item.deliveryFileToken) && (
              <div className="mt-3 rounded-2xl bg-card p-3">
                <p className="mb-1 text-[11px] font-medium text-muted">{t("order.delivery")}</p>
                {item.deliveryContent && <p className="break-all font-mono text-xs text-accent">{item.deliveryContent}</p>}
                {item.deliveryFileToken && (
                  <a
                    href={`/api/v1/files/${item.deliveryFileToken}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-black"
                  >
                    ⬇ {t("order.download")}
                  </a>
                )}
              </div>
            )}
            {order.status === "completed" && !item.hasReview && (
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => {
                  setReviewItem(item.id);
                  setReview({ rating: 5, text: "" });
                }}
              >
                {t("order.leaveReview")}
              </Button>
            )}
          </div>
        ))}
      </Card>

      {reviewItem && (
        <Card className="space-y-3">
          <h2 className="text-sm font-semibold">{t("order.leaveReview")}</h2>
          <Select value={String(review.rating)} onChange={(event) => setReview({ ...review, rating: Number(event.target.value) })}>
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>{"★".repeat(value)} ({value})</option>
            ))}
          </Select>
          <Textarea rows={4} value={review.text} onChange={(event) => setReview({ ...review, text: event.target.value })} />
          <div className="flex gap-2">
            <Button loading={busy} onClick={() => void submitReview()}>{t("common.save")}</Button>
            <Button variant="ghost" onClick={() => setReviewItem(null)}>{t("common.cancel")}</Button>
          </div>
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="text-sm font-semibold">{t("order.payments")}</h2>
          {payments.length === 0 ? (
            <p className="text-xs text-muted">{t("common.empty")}</p>
          ) : (
            payments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between rounded-2xl bg-surface p-2 text-xs">
                <span>#{payment.id} · {payment.provider} · {payment.testMode ? t("app.testMode") : ""}</span>
                <span className="flex items-center gap-2">
                  {money(payment.amountCents)}
                  <Badge tone={payment.status === "succeeded" ? "approved" : "pending"}>{payment.status}</Badge>
                </span>
              </div>
            ))
          )}
        </Card>
        <Card className="space-y-2">
          <h2 className="text-sm font-semibold">{t("order.events")}</h2>
          {events.map((event) => (
            <div key={event.id} className="flex gap-2 text-xs">
              <span className="text-muted">{new Date(event.createdAt).toLocaleTimeString()}</span>
              <span>{event.message ?? event.type}</span>
            </div>
          ))}
        </Card>
      </div>
      {!user && <p className="text-xs text-muted">{t("cart.needAuth")}</p>}
    </div>
  );
}
