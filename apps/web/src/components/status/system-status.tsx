"use client";

import { useQuery } from "@tanstack/react-query";
import { Database, Layers, Server, Zap } from "lucide-react";
import type { ReactNode } from "react";
import type { DependencyCheck, HealthResponse } from "@careerpath/contracts";
import { Card } from "@/components/ui/card";
import { Notice, SkeletonCard } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { cx } from "@/lib/cx";
import { queries } from "@/lib/queries";

const CHECKS: { key: keyof HealthResponse["checks"]; label: string; icon: ReactNode }[] = [
  { key: "postgres", label: "PostgreSQL", icon: <Database /> },
  { key: "redisQueue", label: "Redis · queue", icon: <Layers /> },
  { key: "redisCache", label: "Redis · cache", icon: <Zap /> },
];

function uptime(seconds: number) {
  if (seconds < 120) return `${seconds}s`;
  if (seconds < 7200) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3600)} h`;
}

export function SystemStatus() {
  const { data, error, dataUpdatedAt, isPending } = useQuery(queries.health());

  if (isPending) return <SkeletonCard lines={3} />;
  if (error && !data)
    return (
      <Notice tone="bad">
        <p className="font-medium">API unreachable</p>
        <p className="mt-1 opacity-80">{errorMessage(error)}</p>
      </Notice>
    );
  if (!data) return null;
  const ok = data.status === "ok";

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Dot up={ok} large />
            <div>
              <p className="text-lg font-medium">{ok ? "All systems operational" : "Degraded"}</p>
              <p className="text-xs text-subtle">
                Checked {new Date(dataUpdatedAt).toLocaleTimeString()} · refreshes every 5 s
              </p>
            </div>
          </div>
          <div className="flex gap-6 text-sm">
            <Stat label="Role" value={data.role} />
            <Stat label="Uptime" value={uptime(data.uptimeSeconds)} />
          </div>
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        {CHECKS.map((c) => (
          <CheckCard key={c.key} label={c.label} icon={c.icon} check={data.checks[c.key]} />
        ))}
      </div>
      <p className="flex items-center gap-2 text-xs text-subtle">
        <Server className="size-3.5" /> The API runs on a free host that sleeps after 15 idle
        minutes; the first request after that can take up to a minute.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] tracking-wider text-subtle uppercase">{label}</p>
      <p className="font-medium tabular-nums">{value}</p>
    </div>
  );
}

function CheckCard({
  label,
  icon,
  check,
}: {
  label: string;
  icon: ReactNode;
  check: DependencyCheck;
}) {
  const up = check.status === "up";
  const latency = up ? (check.latencyMs ?? 0) : 0;
  return (
    <Card className="p-5!">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm text-muted [&>svg]:size-4">
          {icon}
          {label}
        </span>
        <Dot up={up} />
      </div>
      <p className="mt-4 text-2xl font-semibold tabular-nums">
        {up ? (
          <>
            {latency}
            <span className="ml-1 text-sm font-normal text-subtle">ms</span>
          </>
        ) : (
          <span className="text-base text-rose-300">{check.error ?? "down"}</span>
        )}
      </p>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cx(
            "h-full rounded-full transition-[width] duration-700",
            up ? "bg-linear-to-r from-emerald-500 to-teal-300" : "bg-rose-500",
          )}
          style={{ width: up ? `${Math.max(4, Math.min(100, 100 - latency))}%` : "100%" }}
        />
      </div>
    </Card>
  );
}

function Dot({ up, large }: { up: boolean; large?: boolean }) {
  return (
    <span
      role="img"
      aria-label={up ? "up" : "down"}
      className={cx(
        "relative inline-flex rounded-full",
        large ? "size-3" : "size-2",
        up ? "bg-emerald-400" : "bg-rose-500",
      )}
    >
      <span
        className={cx(
          "absolute inset-0 animate-ping rounded-full opacity-60",
          up ? "bg-emerald-400" : "bg-rose-500",
        )}
      />
    </span>
  );
}
