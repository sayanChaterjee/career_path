"use client";

import { useQuery } from "@tanstack/react-query";
import { Database, Gauge, Layers, Server } from "lucide-react";
import type { ReactNode } from "react";
import type { HealthResponse } from "@careerpath/contracts";
import { Card } from "@/components/ui/card";
import { Notice, SkeletonCard } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { cx } from "@/lib/cx";
import { queries } from "@/lib/queries";

const SERVICES: {
  key: keyof HealthResponse["services"];
  label: string;
  detail: string;
  icon: ReactNode;
}[] = [
  {
    key: "data",
    label: "Accounts and saved data",
    detail: "Your resumes and plans",
    icon: <Database />,
  },
  {
    key: "processing",
    label: "Reading and planning",
    detail: "New uploads and plans",
    icon: <Layers />,
  },
  {
    key: "limits",
    label: "Speed and fair use",
    detail: "Caching and usage limits",
    icon: <Gauge />,
  },
];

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
        <div className="flex items-center gap-3">
          <Dot up={ok} large />
          <div>
            <p className="text-lg font-medium">{ok ? "All systems operational" : "Degraded"}</p>
            <p className="text-xs text-subtle">
              Checked {new Date(dataUpdatedAt).toLocaleTimeString()} · refreshes every 5 s
            </p>
          </div>
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        {SERVICES.map((s) => {
          const up = data.services[s.key] === "up";
          return (
            <Card key={s.key} className="p-5!">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm text-muted [&>svg]:size-4">
                  {s.icon}
                  {s.label}
                </span>
                <Dot up={up} />
              </div>
              <p className={cx("mt-4 text-lg font-semibold", up ? "text-fg" : "text-bad")}>
                {up ? "Working" : "Unavailable"}
              </p>
              <p className="mt-1 text-xs text-subtle">{s.detail}</p>
            </Card>
          );
        })}
      </div>
      <p className="flex items-center gap-2 text-xs text-subtle">
        <Server className="size-3.5" /> The API runs on a free host that sleeps after 15 idle
        minutes; the first request after that can take up to a minute.
      </p>
    </div>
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
        up ? "bg-good-dot" : "bg-bad-dot",
      )}
    >
      <span
        className={cx(
          "absolute inset-0 animate-ping rounded-full opacity-60",
          up ? "bg-good-dot" : "bg-bad-dot",
        )}
      />
    </span>
  );
}
