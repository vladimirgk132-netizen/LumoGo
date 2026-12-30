"use client";

import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Label, Select, Spinner } from "@/components/ui";

type Promo = { id: number; code: string; discountType: string; value: number; maxUses: number; usedCount: number; minOrderCents: number; isActive: boolean; expiresAt: string | null };

export default function SellerPromoPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<Promo[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ code: "", discountType: "percent", value: "10", maxUses: "100", perUserLimit: "1", minOrderCents: "0" });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: Promo[] }>("/seller?resource=promo");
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

  const create = async () => {
    setBusy(true);
    try {
      await api("/seller?resource=promo", {
        method: "POST",
        body: JSON.stringify({
          code: form.code,
          discountType: form.discountType,
          value: Number(form.value),
          maxUses: Number(form.maxUses),
          perUserLimit: Number(form.perUserLimit),
          minOrderCents: Number(form.minOrderCents),
        }),
      });
      setForm({ code: "", discountType: "percent", value: "10", maxUses: "100", perUserLimit: "1", minOrderCents: "0" });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/seller?resource=promo&id=${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user?.seller) return <EmptyState title={t("seller.title")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("seller.promo")}</h1>

      <Card className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Promo</Label>
          <Input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} placeholder="SALE10" />
        </div>
        <div>
          <Label>Тип</Label>
          <Select value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value })}>
            <option value="percent">% — процентная скидка</option>
            <option value="fixed">₽ — фиксированная (в копейках)</option>
          </Select>
        </div>
        <div>
          <Label>Значение</Label>
          <Input value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} />
        </div>
        <div>
          <Label>Лимит использований</Label>
          <Input value={form.maxUses} onChange={(event) => setForm({ ...form, maxUses: event.target.value })} />
        </div>
        <div>
          <Label>Лимит на пользователя</Label>
          <Input value={form.perUserLimit} onChange={(event) => setForm({ ...form, perUserLimit: event.target.value })} />
        </div>
        <div>
          <Label>Минимальная сумма (коп.)</Label>
          <Input value={form.minOrderCents} onChange={(event) => setForm({ ...form, minOrderCents: event.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <Button loading={busy} onClick={() => void create()}>{t("common.create")}</Button>
        </div>
      </Card>

      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-2">
          {items.map((promo) => (
            <Card key={promo.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{promo.code}</p>
                <p className="text-[11px] text-muted">
                  {promo.discountType === "percent" ? `${promo.value}%` : `${(promo.value / 100).toFixed(2)} ₽`} · {promo.usedCount}/{promo.maxUses || "∞"} · min {(promo.minOrderCents / 100).toFixed(2)} ₽
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={promo.isActive ? "approved" : "hidden"}>{promo.isActive ? "active" : "off"}</Badge>
                <Button size="sm" variant="danger" onClick={() => void remove(promo.id)}>{t("common.delete")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
