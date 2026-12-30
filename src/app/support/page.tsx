"use client";

import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner, Textarea } from "@/components/ui";
import { SUPPORT_CATEGORIES } from "@/lib/i18n";

type Ticket = {
  id: number;
  category: string;
  subject: string;
  description: string;
  status: string;
  orderNumber: string | null;
  createdAt: string;
  messages: { id: number; isStaff: boolean; message: string; createdAt: string }[];
};

export default function SupportPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ category: "orders", subject: "", description: "", orderNumber: "" });
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Record<number, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: Ticket[] }>("/support");
      setTickets(res.items);
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void load();
    else setLoading(false);
  }, [user?.id]);

  const create = async () => {
    setBusy(true);
    try {
      await api("/support", { method: "POST", body: JSON.stringify(form) });
      setForm({ category: "orders", subject: "", description: "", orderNumber: "" });
      push(t("common.success"), "success");
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const send = async (ticketId: number) => {
    try {
      await api("/support", { method: "PATCH", body: JSON.stringify({ ticketId, message: reply[ticketId] }) });
      setReply({ ...reply, [ticketId]: "" });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("support.title")}</h1>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{t("support.new")}</h2>
        <div>
          <Label>{t("support.category")}</Label>
          <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
            {SUPPORT_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {locale === "ru" ? category.ru : category.en}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>{t("support.subject")}</Label>
          <Input value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} />
        </div>
        <div>
          <Label>{t("support.message")}</Label>
          <Textarea rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
        </div>
        <div>
          <Label>{t("order.number")}</Label>
          <Input value={form.orderNumber} onChange={(event) => setForm({ ...form, orderNumber: event.target.value })} placeholder="LG-…" />
        </div>
        <Button loading={busy} onClick={() => void create()}>{t("support.send")}</Button>
      </Card>

      {tickets.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-3">
          {tickets.map((ticket) => (
            <Card key={ticket.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{ticket.subject}</p>
                  <p className="text-[11px] text-muted">
                    #{ticket.id} · {ticket.category} · {new Date(ticket.createdAt).toLocaleString()}
                  </p>
                </div>
                <Badge tone={ticket.status === "resolved" || ticket.status === "closed" ? "approved" : "pending"}>{ticket.status}</Badge>
              </div>
              <p className="text-xs text-muted">{ticket.description}</p>
              <div className="space-y-1">
                {ticket.messages.map((msg) => (
                  <div key={msg.id} className="rounded-2xl bg-surface p-2 text-xs">
                    <span className={msg.isStaff ? "font-medium text-accent" : "font-medium"}>{msg.isStaff ? "LumoGo" : "Вы"}</span>: {msg.message}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Input value={reply[ticket.id] ?? ""} onChange={(event) => setReply({ ...reply, [ticket.id]: event.target.value })} placeholder={t("support.message")} />
                <Button onClick={() => void send(ticket.id)}>{t("support.reply")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
