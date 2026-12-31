"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth, useCart, useI18n, useTheme, useToast } from "@/components/providers";
import { Button, Input, Label, Modal, cx } from "@/components/ui";
import { LOCALES, type Locale } from "@/lib/i18n";

type TelegramWebApp = {
  ready: () => void;
  expand: () => void;
  initData?: string;
  initDataUnsafe?: { start_param?: string };
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: { impactOccurred: (style: string) => void };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const NAV: { href: string; key: string; icon: string }[] = [
  { href: "/", key: "nav.home", icon: "🏠" },
  { href: "/catalog", key: "nav.catalog", icon: "🧭" },
  { href: "/cart", key: "nav.cart", icon: "🛒" },
  { href: "/favorites", key: "nav.favorites", icon: "❤️" },
  { href: "/orders", key: "nav.orders", icon: "📦" },
  { href: "/profile", key: "nav.profile", icon: "👤" },
];

const SELLER_NAV: { href: string; key: string; icon: string }[] = [
  { href: "/seller", key: "seller.overview", icon: "📊" },
  { href: "/seller/products", key: "seller.products", icon: "🧾" },
  { href: "/seller/orders", key: "seller.orders", icon: "📦" },
  { href: "/seller/analytics", key: "seller.analytics", icon: "📈" },
  { href: "/seller/reviews", key: "seller.reviews", icon: "⭐" },
  { href: "/seller/promo", key: "seller.promo", icon: "🏷" },
  { href: "/seller/settings", key: "seller.settings", icon: "⚙️" },
];

const ADMIN_NAV: { href: string; key: string; icon: string }[] = [
  { href: "/admin", key: "common.dashboard", icon: "📊" },
  { href: "/admin/users", key: "admin.users", icon: "👥" },
  { href: "/admin/sellers", key: "admin.sellers", icon: "🏬" },
  { href: "/admin/moderation", key: "admin.products", icon: "🛡" },
  { href: "/admin/orders", key: "admin.orders", icon: "🧾" },
  { href: "/admin/platform", key: "admin.settings", icon: "⚙️" },
  { href: "/admin/ai", key: "admin.ai", icon: "🤖" },
  { href: "/admin/audit", key: "admin.audit", icon: "🧮" },
];

function NavLinks({
  items,
  pathname,
  onNavigate,
}: {
  items: { href: string; key: string; icon: string }[];
  pathname: string;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cx(
              "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition",
              active ? "bg-accent/12 text-accent" : "text-muted hover:bg-surface hover:text-text",
            )}
          >
            <span className="text-base">{item.icon}</span>
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}

function LoginModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { loginEmail, loginDev } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { push } = useToast();

  const submitEmail = async () => {
    setBusy(true);
    setError(null);
    try {
      await loginEmail(email, password, name);
      push(t("common.success"), "success");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setBusy(false);
    }
  };

  const dev = async (role: "buyer" | "seller" | "moderator" | "admin") => {
    setBusy(true);
    try {
      await loginDev(role);
      push(`${t("auth.dev")}: ${role}`, "success");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("auth.login")}>
      <div className="space-y-3">
        <div>
          <Label>{t("auth.emailOrPassword")}</Label>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" inputMode="email" />
        </div>
        <div>
          <Label>{t("auth.password")}</Label>
          <Input value={password} type="password" onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div>
          <Label>{t("auth.name")}</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button className="w-full" loading={busy} onClick={submitEmail}>
          {t("auth.email")}
        </Button>
        {error && <p className="text-xs text-red-300">{error}</p>}
        <div className="rounded-2xl border border-border bg-surface p-3">
          <p className="mb-2 text-xs text-muted">{t("auth.devHint")}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" size="sm" onClick={() => dev("buyer")}>buyer</Button>
            <Button variant="ghost" size="sm" onClick={() => dev("seller")}>seller</Button>
            <Button variant="ghost" size="sm" onClick={() => dev("moderator")}>moderator</Button>
            <Button variant="ghost" size="sm" onClick={() => dev("admin")}>admin</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}


function MobileNavIcon({ name }: { name: "home" | "catalog" | "cart" | "orders" | "profile" }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths = {
    home: <><path d="m3.5 10 8.5-7 8.5 7v9a1.5 1.5 0 0 1-1.5 1.5h-5v-6h-4v6H5A1.5 1.5 0 0 1 3.5 19z" /></>,
    catalog: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.2 4.2M8 10.8h5.6M10.8 8v5.6" /></>,
    cart: <><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 1.9-1.5L20 8H6" /><circle cx="9.5" cy="19" r="1" /><circle cx="17" cy="19" r="1" /></>,
    orders: <><path d="M6 3.5h9l4 4v13H6z" /><path d="M15 3.5v4h4M9 12h7M9 15.5h7" /></>,
    profile: <><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></>,
  };
  return <svg viewBox="0 0 24 24" className="h-[21px] w-[21px]" aria-hidden="true" {...common}>{paths[name]}</svg>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { user, logout, unread, loading } = useAuth();
  const cart = useCart();
  const [loginOpen, setLoginOpen] = useState(false);

  useEffect(() => {
    const tg = typeof window !== "undefined" ? window.Telegram?.WebApp : undefined;
    if (!tg) return;
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.("#0d0d0d");
    tg.setBackgroundColor?.("#0d0d0d");
  }, []);

  const isAdmin = Boolean(user && (user.roles.includes("admin") || user.roles.includes("moderator")));
  const isSeller = Boolean(user?.seller);

  return (
    <div className="grid-bg min-h-dvh selection:bg-accent/20">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-bg/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-accent text-black glow">
              <span className="text-lg font-black">L</span>
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-sm font-bold tracking-tight neon-text">LumoGo</span>
              <span className="text-[10px] text-muted">{t("app.testMode")}</span>
            </span>
          </Link>

          <Link
            href="/catalog"
            className="ml-2 hidden flex-1 items-center gap-2 rounded-2xl border border-border bg-surface px-3 py-2 text-xs text-muted md:flex"
          >
            🔍 {t("common.search")}
          </Link>

          <div className="ml-auto flex items-center gap-2">
            <select
              value={locale}
              onChange={(event) => setLocale(event.target.value as Locale)}
              className="rounded-xl border border-border bg-surface px-2 py-1.5 text-xs text-text"
              aria-label="language"
            >
              {LOCALES.map((item) => (
                <option key={item} value={item}>
                  {item.toUpperCase()}
                </option>
              ))}
            </select>
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : theme === "light" ? "system" : "dark")}
              className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs"
              aria-label="theme"
            >
              {theme === "dark" ? "🌙" : theme === "light" ? "☀️" : "🖥"}
            </button>
            <Link href="/notifications" className="relative rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs">
              🔔
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent2 px-1 text-[10px] text-white">
                  {unread}
                </span>
              )}
            </Link>
            {user ? (
              <div className="flex items-center gap-2">
                <Link href="/profile" className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2 py-1.5 text-xs">
                  <span className="hidden sm:inline">{user.firstName ?? user.username ?? `#${user.id}`}</span>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/20 text-accent">
                    {(user.firstName ?? "U").slice(0, 1).toUpperCase()}
                  </span>
                </Link>
                <Button size="sm" variant="ghost" onClick={() => void logout()}>
                  {t("auth.logout")}
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => setLoginOpen(true)} loading={loading}>
                {t("auth.login")}
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 pb-28 pt-5 md:pb-12 md:pt-7">
        <aside className="hidden w-60 shrink-0 flex-col gap-6 rounded-[1.75rem] border border-border/70 bg-card/55 p-3 shadow-xl shadow-black/10 backdrop-blur-xl md:flex">
          <NavLinks items={NAV} pathname={pathname} />
          {isSeller && (
            <div>
              <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{t("seller.title")}</p>
              <NavLinks items={SELLER_NAV} pathname={pathname} />
            </div>
          )}
          {isAdmin && (
            <div>
              <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{t("admin.title")}</p>
              <NavLinks items={ADMIN_NAV} pathname={pathname} />
            </div>
          )}
          <Link href="/support" className="rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-muted">
            🎧 {t("nav.support")}
          </Link>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <nav className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0b0d0d]/95 shadow-[0_-12px_35px_rgba(0,0,0,.32)] backdrop-blur-2xl md:hidden">
        <div className="mx-auto flex max-w-lg items-stretch justify-around px-2 pb-[max(7px,env(safe-area-inset-bottom))] pt-2">
          {[
            { href: "/", key: "nav.home", icon: "home" as const },
            { href: "/catalog", key: "nav.catalog", icon: "catalog" as const },
            { href: "/cart", key: "nav.cart", icon: "cart" as const, badge: cart.count },
            { href: "/orders", key: "nav.orders", icon: "orders" as const },
            { href: "/profile", key: "nav.profile", icon: "profile" as const },
          ].map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cx(
                  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium transition",
                  active ? "text-accent" : "text-muted hover:text-text",
                )}
              >
                <span className={cx("relative flex h-8 w-10 items-center justify-center rounded-xl transition", active && "bg-accent/10")}>
                  <MobileNavIcon name={item.icon} />
                  {item.badge ? (
                    <span className="absolute -right-0.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent2 px-1 text-[9px] font-bold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="truncate">{t(item.key)}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}
