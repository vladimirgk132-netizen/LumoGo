"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LOCALES, translate, type Locale } from "@/lib/i18n";
import type { SessionUser } from "@/server/session";

/* ------------------------------------------------------------------ theme */

type ThemeMode = "dark" | "light" | "system";
type ThemeContextValue = { theme: ThemeMode; setTheme: (theme: ThemeMode) => void; resolved: "dark" | "light" };
const ThemeContext = createContext<ThemeContextValue>({ theme: "dark", setTheme: () => {}, resolved: "dark" });

function applyTheme(mode: ThemeMode) {
  const prefersLight = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches;
  const resolved = mode === "system" ? (prefersLight ? "light" : "dark") : mode;
  document.documentElement.dataset.theme = resolved;
  return resolved;
}

/* ------------------------------------------------------------------- i18n */

type I18nContextValue = { locale: Locale; setLocale: (locale: Locale) => void; t: (key: string) => string };
const I18nContext = createContext<I18nContextValue>({ locale: "ru", setLocale: () => {}, t: (key) => translate("ru", key) });

/* ------------------------------------------------------------------- auth */

type ApiUser = Omit<SessionUser, "seller"> & {
  seller: { id: number; displayName: string; slug: string; status: string; commissionOverride: string | null } | null;
};
type AuthContextValue = {
  user: ApiUser | null;
  loading: boolean;
  refresh: () => Promise<ApiUser | null>;
  loginTelegram: (initData: string, startParam?: string) => Promise<ApiUser | null>;
  loginEmail: (email: string, password: string, name?: string) => Promise<ApiUser | null>;
  loginDev: (role: "buyer" | "seller" | "moderator" | "admin") => Promise<ApiUser | null>;
  logout: () => Promise<void>;
  unread: number;
  refreshUnread: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue>({} as AuthContextValue);

/* ------------------------------------------------------------------- cart */

type CartContextValue = {
  count: number;
  items: CartApiItem[];
  refresh: () => Promise<void>;
  add: (productId: number, variantId?: number | null, quantity?: number) => Promise<void>;
  setQuantity: (itemId: number, quantity: number) => Promise<void>;
  remove: (itemId: number) => Promise<void>;
};
type CartApiItem = {
  id: number;
  productId: number;
  title: string;
  variantName: string | null;
  image: string | null;
  unitPriceCents: number;
  quantity: number;
  available: number;
  totalCents: number;
  sellerName: string;
  sellerId: number;
  deliveryType: string;
};
const CartContext = createContext<CartContextValue>({} as CartContextValue);

/* ------------------------------------------------------------------ toast */

type Toast = { id: number; message: string; kind: "success" | "error" | "info" };
type ToastContextValue = { push: (message: string, kind?: Toast["kind"]) => void };
const ToastContext = createContext<ToastContextValue>({ push: () => {} });

export type ApiEnvelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!payload) throw new Error("network_error");
  if (!payload.ok) throw new Error(payload.error.message || payload.error.code);
  return payload.data;
}

export function Providers({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [locale, setLocaleState] = useState<Locale>("ru");
  const [user, setUser] = useState<ApiUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);
  const [cart, setCart] = useState<{ count: number; items: CartApiItem[] }>({ count: 0, items: [] });
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const storedTheme = (localStorage.getItem("lumogo_theme") as ThemeMode | null) ?? "dark";
    const storedLocale = (localStorage.getItem("lumogo_locale") as Locale | null) ?? "ru";
    setThemeState(storedTheme);
    setLocaleState(LOCALES.includes(storedLocale) ? storedLocale : "ru");
    applyTheme(storedTheme);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    localStorage.setItem("lumogo_theme", next);
    applyTheme(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    localStorage.setItem("lumogo_locale", next);
    document.documentElement.lang = next;
  }, []);

  const t = useCallback((key: string) => translate(locale, key), [locale]);

  const push = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => setToasts((prev) => prev.filter((toast) => toast.id !== id)), 3600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ user: ApiUser }>("/auth");
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const data = await api<{ count: number; items: CartApiItem[] }>("/cart");
      setCart({ count: data.count, items: data.items });
    } catch {
      setCart({ count: 0, items: [] });
    }
  }, []);

  const refreshUnread = useCallback(async () => {
    try {
      const data = await api<{ unread: number }>("/notifications");
      setUnread(data.unread);
    } catch {
      setUnread(0);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void refreshUnread();
  }, [refresh, refreshUnread]);

  useEffect(() => {
    if (user) void refreshCart();
    else setCart({ count: 0, items: [] });
  }, [user?.id, refreshCart]);

  const loginTelegram = useCallback(
    async (initData: string, startParam?: string) => {
      const data = await api<{ user: ApiUser }>("/auth", {
        method: "POST",
        body: JSON.stringify({ action: "telegram", initData, startParam }),
      });
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const loginEmail = useCallback(async (email: string, password: string, name?: string) => {
    const data = await api<{ user: ApiUser }>("/auth", {
      method: "POST",
      body: JSON.stringify({ action: "email", email, password, name }),
    });
    setUser(data.user);
    return data.user;
  }, []);

  const loginDev = useCallback(async (role: "buyer" | "seller" | "moderator" | "admin") => {
    const data = await api<{ user: ApiUser }>("/auth", {
      method: "POST",
      body: JSON.stringify({ action: "dev", role }),
    });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await api("/auth", { method: "POST", body: JSON.stringify({ action: "logout" }) });
    setUser(null);
    setCart({ count: 0, items: [] });
  }, []);

  const addToCart = useCallback(
    async (productId: number, variantId?: number | null, quantity = 1) => {
      const data = await api<{ count: number; items: CartApiItem[] }>("/cart", {
        method: "POST",
        body: JSON.stringify({ productId, variantId: variantId ?? null, quantity }),
      });
      setCart({ count: data.count, items: data.items });
    },
    [],
  );

  const setQuantity = useCallback(async (itemId: number, quantity: number) => {
    const data = await api<{ count: number; items: CartApiItem[] }>("/cart", {
      method: "PATCH",
      body: JSON.stringify({ itemId, quantity }),
    });
    setCart({ count: data.count, items: data.items });
  }, []);

  const removeItem = useCallback(async (itemId: number) => {
    const data = await api<{ count: number; items: CartApiItem[] }>(`/cart?itemId=${itemId}`, { method: "DELETE" });
    setCart({ count: data.count, items: data.items });
  }, []);

  const themeValue = useMemo<ThemeContextValue>(() => {
    const prefersLight = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches;
    return { theme, setTheme, resolved: theme === "system" ? (prefersLight ? "light" : "dark") : theme };
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={themeValue}>
      <I18nContext.Provider value={{ locale, setLocale, t }}>
        <AuthContext.Provider
          value={{ user, loading, refresh, loginTelegram, loginEmail, loginDev, logout, unread, refreshUnread }}
        >
          <CartContext.Provider value={{ count: cart.count, items: cart.items, refresh: refreshCart, add: addToCart, setQuantity, remove: removeItem }}>
            <ToastContext.Provider value={{ push }}>
              {children}
              <div className="pointer-events-none fixed inset-x-0 bottom-24 z-100 flex flex-col items-center gap-2 px-4 md:bottom-8">
                {toasts.map((toast) => (
                  <div
                    key={toast.id}
                    className={`animate-fade pointer-events-auto max-w-sm rounded-2xl border px-4 py-2 text-sm shadow-lg ${
                      toast.kind === "error"
                        ? "border-red-500/40 bg-red-500/10 text-red-200"
                        : toast.kind === "success"
                          ? "border-accent/40 bg-accent/10 text-accent"
                          : "border-border bg-card text-text"
                    }`}
                  >
                    {toast.message}
                  </div>
                ))}
              </div>
            </ToastContext.Provider>
          </CartContext.Provider>
        </AuthContext.Provider>
      </I18nContext.Provider>
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
export const useI18n = () => useContext(I18nContext);
export const useAuth = () => useContext(AuthContext);
export const useCart = () => useContext(CartContext);
export const useToast = () => useContext(ToastContext);

export function money(cents: number, currency = "RUB"): string {
  const value = cents / 100;
  const symbol = currency === "RUB" ? "₽" : currency;
  return `${value.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ${symbol}`;
}
