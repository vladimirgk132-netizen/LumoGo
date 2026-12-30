"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useAuth, useI18n, useToast } from "@/components/providers";
import { Badge, Button, Card, EmptyState, Spinner } from "@/components/ui";

type Notification = { id: number; type: string; title: string; body: string | null; link: string | null; isRead: boolean; createdAt: string };

export default function NotificationsPage() {
  const { t } = useI18n();
  const { user, refreshUnread } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api<{ items: Notification[]; unread: number }>("/notifications");
      setItems(res.items);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) void load();
    else setLoading(false);
  }, [user?.id]);

  const markAll = async () => {
    try {
      await api("/notifications", { method: "PATCH", body: JSON.stringify({ all: true }) });
      await load();
      refreshUnread();
      push(t("common.success"), "success");
    } catch (e) {
      push(e instanceof Error ? e.message : t("common.error"), "error");
    }
  };

  if (loading) return <Spinner label={t("common.loading")} />;
  if (!user) return <EmptyState title={t("cart.needAuth")} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">{t("nav.notifications")}</h1>
        <Button size="sm" variant="outline" onClick={() => void markAll()}>{t("common.confirm")}</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState title={t("common.empty")} />
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <Card key={item.id} className={item.isRead ? "opacity-70" : ""}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{item.title}</p>
                  {item.body && <p className="text-xs text-muted">{item.body}</p>}
                  <p className="mt-1 text-[10px] text-muted">{new Date(item.createdAt).toLocaleString()}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge tone={item.type === "dispute" ? "disputed" : "pending"}>{item.type}</Badge>
                  {item.link && (
                    <Link href={item.link} className="text-[11px] font-medium text-accent">
                      →
                    </Link>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
