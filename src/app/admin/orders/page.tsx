"use client";

import { useCallback, useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Spinner, Tabs } from "@/components/ui";
import { DISPUTE_REASONS } from "@/lib/i18n";

type AdminOrder = { id: number; orderNumber: string; status: string; totalCents: number; commissionCents: number; sellerEarningsCents: number; buyerName: string; createdAt: string };
type AdminDispute = { id: number; orderId: number; orderNumber: string | null; totalCents: number; reason: string; description: string; status: string; resolution: string | null; messages: { id: number; authorRole: string; message: string; createdAt: string }[]; createdAt: string };
type AdminTicket = { id: number; subject: string; description: string; category: string; status: string; userName: string; orderNumber: string | null; createdAt: string; messages: { id: number; isStaff: boolean; message: string; createdAt: string }[] };

export default function AdminOrdersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState("orders");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [disputes, setDisputes] = useState<AdminDispute[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [note, setNote] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [o, d, s] = await Promise.all([
        api<{ items: AdminOrder[] }>("/admin?resource=orders&limit=50"),
        api<{ items: AdminDispute[] }>("/admin?resource=disputes&limit=50"),
        api<{ items: AdminTicket[] }>("/admin?resource=support&limit=50"),
      ]);
      setOrders(o.items);
      setDisputes(d.items);
      setTickets(s.items);
    } catch (e) {
      push(e instanceof Error ? e.message : "error", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
    else setLoading(false);
  }, [user?.id, load]);

  const run = async (resource: string, body: Record<string, unknown>, id: number) => {
    setBusyId(id);
    try {
      await api(`/admin?resource=${resource}`, { method: "PATCH", body: JSON.stringify(body) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("admin.orders")} / {t("admin.disputes")} / {t("admin.support")}</h1>
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "orders", label: `${t("common.orders")} (${orders.length})` },
          { id: "disputes", label: `${t("admin.disputes")} (${disputes.length})` },
          { id: "support", label: `${t("admin.support")} (${tickets.length})` },
        ]}
      />

      {tab === "orders" && (
        <div className="space-y-2">
          {orders.map((order) => (
            <Card key={order.id} className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{order.orderNumber}</p>
                <p className="text-[11px] text-muted">
                  {order.buyerName} · {money(order.totalCents)} · комиссия {money(order.commissionCents)} · {new Date(order.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={order.status}>{t(`status.${order.status}`)}</Badge>
                <Button size="sm" variant="outline" loading={busyId === order.id} onClick={() => void run("orders", { orderId: order.id, action: "complete" }, order.id)}>{t("common.confirm")}</Button>
                <Button size="sm" variant="accent2" loading={busyId === order.id} onClick={() => void run("orders", { orderId: order.id, action: "refund", reason: note[order.id] ?? "возврат" }, order.id)}>{t("admin.refund")}</Button>
                <Button size="sm" variant="danger" loading={busyId === order.id} onClick={() => void run("orders", { orderId: order.id, action: "cancel" }, order.id)}>{t("common.cancel")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "disputes" && (
        <div className="space-y-3">
          {disputes.map((dispute) => (
            <Card key={dispute.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">
                    #{dispute.id} · {dispute.orderNumber} · {money(dispute.totalCents)}
                  </p>
                  <p className="text-[11px] text-muted">
                    {t(DISPUTE_REASONS.find((r) => r.value === dispute.reason)?.key ?? "dispute.reasonOther")} · {new Date(dispute.createdAt).toLocaleString()}
                  </p>
                </div>
                <Badge tone={dispute.status === "resolved" ? "approved" : "pending"}>{dispute.status}</Badge>
              </div>
              <p className="text-xs text-muted">{dispute.description}</p>
              <div className="space-y-1">
                {dispute.messages.map((message) => (
                  <p key={message.id} className="rounded-2xl bg-surface p-2 text-[11px]">
                    <span className="font-medium text-accent">{message.authorRole}</span>: {message.message}
                  </p>
                ))}
              </div>
              <Input value={note[dispute.id] ?? ""} onChange={(event) => setNote({ ...note, [dispute.id]: event.target.value })} placeholder={t("support.message")} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" loading={busyId === dispute.id} onClick={() => void run("disputes", { disputeId: dispute.id, action: "resolve_buyer", note: note[dispute.id] }, dispute.id)}>{t("admin.resolveBuyer")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === dispute.id} onClick={() => void run("disputes", { disputeId: dispute.id, action: "resolve_seller", note: note[dispute.id] }, dispute.id)}>{t("admin.resolveSeller")}</Button>
                <Button size="sm" variant="outline" loading={busyId === dispute.id} onClick={() => void run("disputes", { disputeId: dispute.id, action: "more_info", note: note[dispute.id] }, dispute.id)}>{t("admin.moreInfo")}</Button>
                <Button size="sm" variant="outline" loading={busyId === dispute.id} onClick={() => void run("disputes", { disputeId: dispute.id, action: "redelivery", note: note[dispute.id] }, dispute.id)}>{t("admin.redelivery")}</Button>
                <Button size="sm" variant="accent2" loading={busyId === dispute.id} onClick={() => void run("disputes", { disputeId: dispute.id, action: "refund", note: note[dispute.id] }, dispute.id)}>{t("admin.refund")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "support" && (
        <div className="space-y-3">
          {tickets.map((ticket) => (
            <Card key={ticket.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{ticket.subject}</p>
                  <p className="text-[11px] text-muted">
                    #{ticket.id} · {ticket.category} · {ticket.userName} · {ticket.orderNumber ?? "—"} · {new Date(ticket.createdAt).toLocaleString()}
                  </p>
                </div>
                <Badge tone={ticket.status === "resolved" || ticket.status === "closed" ? "approved" : "pending"}>{ticket.status}</Badge>
              </div>
              <p className="text-xs text-muted">{ticket.description}</p>
              <div className="space-y-1">
                {ticket.messages.map((message) => (
                  <p key={message.id} className="rounded-2xl bg-surface p-2 text-[11px]">
                    <span className={message.isStaff ? "font-medium text-accent" : "font-medium"}>{message.isStaff ? "Staff" : "User"}</span>: {message.message}
                  </p>
                ))}
              </div>
              <Input value={note[ticket.id] ?? ""} onChange={(event) => setNote({ ...note, [ticket.id]: event.target.value })} placeholder={t("support.message")} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" loading={busyId === ticket.id} onClick={() => void run("support", { ticketId: ticket.id, message: note[ticket.id], status: "in_progress" }, ticket.id)}>{t("support.reply")}</Button>
                <Button size="sm" variant="outline" loading={busyId === ticket.id} onClick={() => void run("support", { ticketId: ticket.id, status: "resolved" }, ticket.id)}>{t("common.confirm")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === ticket.id} onClick={() => void run("support", { ticketId: ticket.id, status: "closed" }, ticket.id)}>{t("common.close")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
