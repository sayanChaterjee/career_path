import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

const NOTICE = {
  neutral: ["border-line bg-white/[0.03] text-zinc-300", Info],
  good: ["border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200", CheckCircle2],
  warn: ["border-amber-400/20 bg-amber-400/[0.06] text-amber-100", AlertTriangle],
  bad: ["border-rose-400/20 bg-rose-400/[0.06] text-rose-200", XCircle],
} as const;

export function Notice({
  tone = "neutral",
  children,
  className,
}: {
  tone?: keyof typeof NOTICE;
  children: ReactNode;
  className?: string;
}) {
  const [style, Icon] = NOTICE[tone];
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cx(
        "flex gap-3 rounded-xl border px-4 py-3 text-sm leading-relaxed",
        style,
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0 opacity-80" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent opacity-80",
        className,
      )}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("skeleton rounded-lg", className)} />;
}

export function SkeletonCard({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cx("rounded-2xl border border-line bg-raised/60 p-6", className)}
    >
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-5 h-6 w-2/3" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cx("mt-3 h-3", i % 2 ? "w-5/6" : "w-full")} />
      ))}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-fg"
    >
      <span className="transition-transform group-hover:-translate-x-0.5">←</span>
      {children}
    </Link>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[0.03] px-3 py-1 text-xs text-muted backdrop-blur">
      <span className="size-1.5 animate-pulse-ring rounded-full bg-brand" />
      {children}
    </span>
  );
}
