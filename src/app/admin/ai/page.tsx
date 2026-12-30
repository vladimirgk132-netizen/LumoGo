"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Spinner, StatCard } from "@/components/ui";

type AiResult = {
  id: number;
  jobId: number;
  productId: number;
  status: string;
  problemCategory: string | null;
  explanation: string | null;
  violations: string[];
  recommendations: string[];
  confidence: string | null;
  improvedDescription: string | null;
  model: string | null;
  createdAt: string;
  productTitle: string;
  productStatus: string;
  sellerName: string | null;
  trigger: string;
  durationMs: number | null;
  costUsd: string | null;
  error: string | null;
};

export default function AdminAiPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<AiResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [comment, setComment] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ items: AiResult[] }>("/admin?resource=ai&limit=50");
      setItems(res.items);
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

  const act = async (jobId: number, action: string) => {
    setBusyId(jobId);
    try {
      await api("/admin?resource=ai", { method: "PATCH", body: JSON.stringify({ jobId, action, comment: comment[jobId] }) });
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

  const approved = items.filter((i) => i.status === "approved").length;
  const rejected = items.filter((i) => i.status === "rejected").length;
  const needsReview = items.filter((i) => i.status === "needs_review").length;
  const needsEdit = items.filter((i) => i.status === "needs_edit").length;
  const failed = items.filter((i) => Boolean(i.error)).length;
  const avg = items.length ? Math.round(items.reduce((sum, i) => sum + (i.durationMs ?? 0), 0) / items.length) : 0;

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold tracking-tight">{t("admin.ai")} — LumoGo AI</h1>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("common.all")} value={items.length} tone="accent" />
        <StatCard label={t("ai.statusApproved")} value={approved} />
        <StatCard label={t("ai.statusRejected")} value={rejected} tone="accent2" />
        <StatCard label={t("ai.statusNeedsReview")} value={needsReview} />
      </div>
      <p className="text-[11px] text-muted">
        {t("ai.statusNeedsEdit")}: {needsEdit} · ошибок: {failed} · среднее время: {avg} мс · {!process.env.OPENAI_API_KEY ? t("ai.offline") : "OpenAI включён"}
      </p>

      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} hint={t("ai.title")} />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/product/${item.productId}`} className="text-sm font-semibold hover:text-accent">
                    {item.productTitle}
                  </Link>
                  <p className="text-[11px] text-muted">
                    #{item.productId} · {item.sellerName} · {item.trigger} · {item.model} · {new Date(item.createdAt).toLocaleString()} · {item.durationMs} мс · {item.costUsd ?? "0"} USD
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge tone={item.status}>{t(`ai.status${item.status.slice(0, 1).toUpperCase()}${item.status.slice(1)}`)}</Badge>
                  <Badge tone={item.productStatus}>{t(`status.${item.productStatus}`)}</Badge>
                </div>
              </div>
              <p className="text-xs text-muted">{item.explanation}</p>
              {item.violations.length > 0 && (
                <div>
                  <p className="text-[11px] font-medium">{t("ai.violations")}</p>
                  <ul className="ml-4 list-disc text-[11px] text-muted">
                    {item.violations.map((violation, index) => <li key={index}>{violation}</li>)}
                  </ul>
                </div>
              )}
              {item.recommendations.length > 0 && (
                <div>
                  <p className="text-[11px] font-medium">{t("ai.recommendations")}</p>
                  <ul className="ml-4 list-disc text-[11px] text-accent">
                    {item.recommendations.map((item2, index) => <li key={index}>{item2}</li>)}
                  </ul>
                </div>
              )}
              <p className="text-[11px] text-muted">{t("ai.confidence")}: {item.confidence ? `${Math.round(Number(item.confidence) * 100)}%` : "—"}</p>
              {item.error && <p className="text-[11px] text-red-300">{item.error}</p>}
              <Input value={comment[item.jobId] ?? ""} placeholder={t("support.message")} onChange={(event) => setComment({ ...comment, [item.jobId]: event.target.value })} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" loading={busyId === item.jobId} onClick={() => void act(item.jobId, "approve")}>{t("admin.approve")}</Button>
                <Button size="sm" variant="danger" loading={busyId === item.jobId} onClick={() => void act(item.jobId, "reject")}>{t("admin.reject")}</Button>
                <Button size="sm" variant="outline" loading={busyId === item.jobId} onClick={() => void act(item.jobId, "retry")}>{t("admin.retry")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === item.jobId} onClick={() => void act(item.jobId, "comment")}>{t("support.reply")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
