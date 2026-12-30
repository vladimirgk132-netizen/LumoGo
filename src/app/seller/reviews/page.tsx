"use client";

import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Input, Rating, Spinner } from "@/components/ui";

type SellerReview = {
  id: number;
  rating: number;
  text: string | null;
  sellerReply: string | null;
  productTitle: string | null;
  authorName: string;
  createdAt: string;
};

export default function SellerReviewsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<SellerReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState<Record<number, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: SellerReview[] }>("/seller?resource=reviews");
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

  const send = async (reviewId: number) => {
    try {
      await api("/seller?resource=reviews", { method: "POST", body: JSON.stringify({ reviewId, message: reply[reviewId] }) });
      setReply({ ...reply, [reviewId]: "" });
      await load();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user?.seller) return <EmptyState title={t("seller.title")} />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">{t("seller.reviews")}</h1>
      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-3">
          {items.map((review) => (
            <Card key={review.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{review.authorName}</p>
                  <p className="text-[11px] text-muted">{review.productTitle}</p>
                </div>
                <Rating value={review.rating} />
              </div>
              {review.text && <p className="text-xs text-muted">{review.text}</p>}
              {review.sellerReply && <Badge tone="approved">↩ {review.sellerReply}</Badge>}
              <div className="flex gap-2">
                <Input value={reply[review.id] ?? ""} onChange={(event) => setReply({ ...reply, [review.id]: event.target.value })} placeholder={t("support.message")} />
                <Button onClick={() => void send(review.id)}>{t("support.reply")}</Button>
              </div>
              <p className="text-[10px] text-muted">{new Date(review.createdAt).toLocaleString()}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
