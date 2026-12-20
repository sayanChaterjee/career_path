import { AlertTriangle, ArrowLeft, Info } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export function Notice({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "warn" | "bad";
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === "neutral" ? Info : AlertTriangle;
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cx(
        "flex gap-3 rounded-lg border px-4 py-3 text-[15px] leading-relaxed",
        tone === "bad" ? "border-bad/40 text-bad" : "border-line-strong text-fg",
        className,
      )}
    >
      <Icon className="mt-[3px] size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent",
        className,
      )}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xs bg-elevated", className)} />;
}

export function Loading({ lines = 4, className }: { lines?: number; className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={className}>
      <Skeleton className="h-10 w-2/5" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cx("h-3", i ? "mt-4" : "mt-8", i % 2 ? "w-3/5" : "w-4/5")} />
      ))}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-2 text-[15px] text-muted transition-colors hover:text-fg"
    >
      <ArrowLeft className="size-[18px]" strokeWidth={1.75} aria-hidden />
      {children}
    </Link>
  );
}
