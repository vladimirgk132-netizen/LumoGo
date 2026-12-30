"use client";

import { useCallback, useEffect, useState } from "react";
import { api, money, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Spinner, Tabs } from "@/components/ui";

type AdminProduct = { id: number; title: string; status: string; priceCents: number; sellerName: string | null; moderationNote: string | null; categoryId: number | null; createdAt: string };
type AdminReview = { id: number; rating: number; text: string | null; isHidden: boolean; hiddenReason: string | null; authorName: string; productTitle: string | null; createdAt: string };
type AdminReport = { id: number; reason: string; status: string; reviewId: number; createdAt: string };
type AdminComplaint = { id: number; action: string; reason: string | null; productTitle: string | null; createdAt: string };

export default function AdminModerationPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState("products");
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [complaints, setComplaints] = useState<AdminComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [note, setNote] = useState<Record<number, string>>({});
  const [category, setCategory] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, r, rp, mc] = await Promise.all([
        api<{ items: AdminProduct[] }>("/admin?resource=products&limit=50"),
        api<{ items: AdminReview[] }>("/admin?resource=reviews&limit=50"),
        api<{ items: AdminReport[] }>("/admin?resource=reports&limit=50"),
        api<{ items: AdminComplaint[] }>("/admin?resource=moderation&limit=50"),
      ]);
      setProducts(p.items);
      setReviews(r.items);
      setReports(rp.items);
      setComplaints(mc.items);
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

  const productAction = async (productId: number, action: string) => {
    setBusyId(productId);
    try {
      await api("/admin?resource=products", {
        method: "PATCH",
        body: JSON.stringify({ productId, action, reason: note[productId], categoryId: action === "category" ? Number(category[productId]) : undefined }),
      });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const reviewAction = async (reviewId: number, action: string) => {
    setBusyId(reviewId);
    try {
      await api("/admin?resource=reviews", { method: "PATCH", body: JSON.stringify({ reviewId, action, reason: note[reviewId] }) });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const reportAction = async (reportId: number, action: string) => {
    setBusyId(reportId);
    try {
      await api("/admin?resource=reports", { method: "PATCH", body: JSON.stringify({ reportId, action }) });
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
      <h1 className="text-xl font-bold tracking-tight">{t("admin.products")} / {t("admin.reviews")}</h1>
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "products", label: `${t("common.products")} (${products.length})` },
          { id: "reviews", label: `${t("common.reviews")} (${reviews.length})` },
          { id: "reports", label: `${t("admin.reports")} (${reports.length})` },
          { id: "complaints", label: `${t("common.report")} (${complaints.length})` },
        ]}
      />

      {tab === "products" && (
        <div className="space-y-3">
          {products.map((product) => (
            <Card key={product.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{product.title}</p>
                  <p className="text-[11px] text-muted">
                    #{product.id} · {product.sellerName} · {money(product.priceCents)} · {new Date(product.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <Badge tone={product.status}>{t(`status.${product.status}`)}</Badge>
              </div>
              {product.moderationNote && <p className="text-[11px] text-accent">{product.moderationNote}</p>}
              <Input value={note[product.id] ?? ""} placeholder={t("support.message")} onChange={(event) => setNote({ ...note, [product.id]: event.target.value })} />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" loading={busyId === product.id} onClick={() => void productAction(product.id, "approve")}>{t("admin.approve")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === product.id} onClick={() => void productAction(product.id, "reject")}>{t("admin.reject")}</Button>
                <Button size="sm" variant="outline" loading={busyId === product.id} onClick={() => void productAction(product.id, "hide")}>{t("admin.hide")}</Button>
                <Button size="sm" variant="outline" loading={busyId === product.id} onClick={() => void productAction(product.id, "restore")}>{t("admin.restore")}</Button>
                <Button size="sm" variant="danger" loading={busyId === product.id} onClick={() => void productAction(product.id, "delete")}>{t("common.delete")}</Button>
                <Input className="w-24" placeholder="cat id" value={category[product.id] ?? ""} onChange={(event) => setCategory({ ...category, [product.id]: event.target.value })} />
                <Button size="sm" variant="ghost" loading={busyId === product.id} onClick={() => void productAction(product.id, "category")}>{t("common.categories")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "reviews" && (
        <div className="space-y-3">
          {reviews.map((review) => (
            <Card key={review.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{review.authorName} · ★ {review.rating}</p>
                  <p className="text-[11px] text-muted">{review.productTitle}</p>
                </div>
                <Badge tone={review.isHidden ? "hidden" : "approved"}>{review.isHidden ? "hidden" : "published"}</Badge>
              </div>
              {review.text && <p className="text-xs text-muted">{review.text}</p>}
              <div className="flex gap-2">
                <Button size="sm" variant="outline" loading={busyId === review.id} onClick={() => void reviewAction(review.id, review.isHidden ? "unhide" : "hide")}>
                  {review.isHidden ? t("admin.restore") : t("admin.hide")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "reports" && (
        <div className="space-y-3">
          {reports.map((report) => (
            <Card key={report.id} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm">#{report.id} · {t("common.report")} {report.reviewId}</p>
                <p className="text-[11px] text-muted">{report.reason} · {new Date(report.createdAt).toLocaleDateString()}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={report.status === "open" ? "pending" : "approved"}>{report.status}</Badge>
                <Button size="sm" variant="outline" loading={busyId === report.id} onClick={() => void reportAction(report.id, "resolve")}>{t("common.confirm")}</Button>
                <Button size="sm" variant="ghost" loading={busyId === report.id} onClick={() => void reportAction(report.id, "dismiss")}>{t("common.cancel")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "complaints" && (
        <div className="space-y-3">
          {complaints.map((complaint) => (
            <Card key={complaint.id}>
              <p className="text-sm">{complaint.action}</p>
              <p className="text-[11px] text-muted">{complaint.reason} · {complaint.productTitle}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
