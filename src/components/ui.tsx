"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger" | "accent2";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

export function Button({ variant = "primary", size = "md", loading, className, children, ...rest }: ButtonProps) {
  const base = "inline-flex items-center justify-center gap-2 rounded-2xl font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed";
  const sizes = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2.5 text-sm", lg: "px-5 py-3 text-base" } as const;
  const variants = {
    primary: "bg-accent text-black hover:brightness-110 glow",
    accent2: "bg-accent2 text-white hover:brightness-110",
    ghost: "bg-surface text-text hover:bg-border/60",
    outline: "border border-border bg-transparent text-text hover:bg-surface",
    danger: "bg-red-500/90 text-white hover:bg-red-500",
  } as const;
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} disabled={rest.disabled || loading} {...rest}>
      {loading && <span className="animate-spin-slow h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function Card({ children, className, as }: { children: ReactNode; className?: string; as?: "div" | "section" }) {
  const Tag = as ?? "div";
  return <Tag className={cx("rounded-3xl border border-border bg-card p-4", className)}>{children}</Tag>;
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "w-full rounded-2xl border border-border bg-surface px-3 py-2.5 text-sm text-text outline-none transition placeholder:text-muted focus:border-accent",
        className,
      )}
      {...rest}
    />
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(
        "w-full rounded-2xl border border-border bg-surface px-3 py-2.5 text-sm text-text outline-none transition placeholder:text-muted focus:border-accent",
        className,
      )}
      {...rest}
    />
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx(
        "w-full rounded-2xl border border-border bg-surface px-3 py-2.5 text-sm text-text outline-none transition focus:border-accent",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-xs font-medium text-muted">{children}</span>;
}

const statusTone: Record<string, string> = {
  approved: "border-accent/40 bg-accent/10 text-accent",
  completed: "border-accent/40 bg-accent/10 text-accent",
  active: "border-accent/40 bg-accent/10 text-accent",
  pending: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  processing: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  awaiting_payment: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  awaiting_confirmation: "border-sky-400/40 bg-sky-400/10 text-sky-300",
  paid_test: "border-sky-400/40 bg-sky-400/10 text-sky-300",
  needs_edit: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  needs_review: "border-sky-400/40 bg-sky-400/10 text-sky-300",
  rejected: "border-red-500/40 bg-red-500/10 text-red-300",
  disputed: "border-accent2/40 bg-accent2/10 text-accent2",
  cancelled: "border-border bg-surface text-muted",
  refunded: "border-border bg-surface text-muted",
  hidden: "border-border bg-surface text-muted",
  archived: "border-border bg-surface text-muted",
  draft: "border-border bg-surface text-muted",
  blocked: "border-red-500/40 bg-red-500/10 text-red-300",
  limited: "border-amber-400/40 bg-amber-400/10 text-amber-300",
};

export function Badge({ children, tone, className }: { children: ReactNode; tone?: string; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium",
        tone && statusTone[tone] ? statusTone[tone] : "border-border bg-surface text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-muted">
      <span className="animate-spin-slow h-5 w-5 rounded-full border-2 border-accent border-t-transparent" />
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <div className="text-3xl">✨</div>
      <p className="text-sm font-medium text-text">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted">{hint}</p>}
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 md:items-center md:p-6" onClick={onClose}>
      <div
        className={cx(
          "animate-fade max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-border bg-card p-5 md:rounded-3xl",
          wide ? "md:max-w-2xl" : "md:max-w-md",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-full bg-surface px-3 py-1 text-xs text-muted">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Rating({ value, count, size = "sm" }: { value: string | number; count?: number; size?: "sm" | "md" }) {
  const numeric = Number(value) || 0;
  return (
    <span className={cx("inline-flex items-center gap-1", size === "sm" ? "text-xs" : "text-sm")}>
      <span className="text-amber-400">★</span>
      <span className="font-medium text-text">{numeric.toFixed(1)}</span>
      {count != null && <span className="text-muted">({count})</span>}
    </span>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={cx(
            "shrink-0 rounded-2xl border px-3.5 py-2 text-xs font-medium transition",
            active === tab.id ? "border-accent bg-accent/12 text-accent" : "border-border bg-card text-muted hover:text-text",
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function SectionHeader({ title, hint, href, linkLabel }: { title: string; hint?: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {href && (
        <Link href={href} className="text-xs font-medium text-accent hover:underline">
          {linkLabel ?? "→"}
        </Link>
      )}
    </div>
  );
}

export function StatCard({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "accent" | "accent2" | "muted" }) {
  return (
    <div className="rounded-3xl border border-border bg-card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={cx("mt-1 text-xl font-semibold", tone === "accent" && "text-accent", tone === "accent2" && "text-accent2")}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}
