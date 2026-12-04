"use client";

import { useEffect, useState } from "react";
import { HealthResponse, type DependencyCheck } from "@careerpath/contracts";
import { apiGet } from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "ok"; health: HealthResponse; checkedAt: Date }
  | { kind: "error"; message: string; checkedAt: Date };

const LABELS: Record<keyof HealthResponse["checks"], string> = {
  postgres: "PostgreSQL",
  redisQueue: "Redis (queue)",
  redisCache: "Redis (cache)",
};

export function SystemStatus() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        // 503 still carries a valid health body that names what is down.
        const health = await apiGet("/health", HealthResponse, { okStatuses: [503] });
        if (active) setState({ kind: "ok", health, checkedAt: new Date() });
      } catch (err) {
        if (active)
          setState({
            kind: "error",
            message: err instanceof Error ? err.message : "Unknown error",
            checkedAt: new Date(),
          });
      }
    };
    void load();
    const id = setInterval(load, 5_000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  if (state.kind === "loading") {
    return <p className="text-sm text-zinc-500">Checking the API…</p>;
  }

  if (state.kind === "error") {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
        <p className="font-medium">API unreachable</p>
        <p className="mt-1">{state.message}. Is it running on port 4000?</p>
      </div>
    );
  }

  const { health } = state;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        <Dot up={health.status === "ok"} />
        <span className="font-medium">API {health.status === "ok" ? "healthy" : "degraded"}</span>
        <span className="text-zinc-500">
          · role {health.role} · up {health.uptimeSeconds}s · checked{" "}
          {state.checkedAt.toLocaleTimeString()}
        </span>
      </div>
      <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((key) => (
          <CheckRow key={key} label={LABELS[key]} check={health.checks[key]} />
        ))}
      </ul>
    </div>
  );
}

function CheckRow({ label, check }: { label: string; check: DependencyCheck }) {
  return (
    <li className="flex items-center justify-between px-4 py-3 text-sm">
      <span className="flex items-center gap-2">
        <Dot up={check.status === "up"} />
        {label}
      </span>
      <span className="text-zinc-500 tabular-nums">
        {check.status === "up" ? `${check.latencyMs} ms` : check.error}
      </span>
    </li>
  );
}

function Dot({ up }: { up: boolean }) {
  return (
    <span
      aria-label={up ? "up" : "down"}
      className={`inline-block size-2 rounded-full ${up ? "bg-emerald-500" : "bg-red-500"}`}
    />
  );
}
