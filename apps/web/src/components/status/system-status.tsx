"use client";

import { useQuery } from "@tanstack/react-query";
import type { HealthResponse } from "@careerpath/contracts";
import { Loading, Notice } from "@/components/ui/feedback";
import { errorMessage } from "@/lib/api";
import { cx } from "@/lib/cx";
import { queries } from "@/lib/queries";

const SERVICES: { key: keyof HealthResponse["services"]; label: string; detail: string }[] = [
  { key: "data", label: "Accounts and saved data", detail: "Your resumes and plans" },
  { key: "processing", label: "Reading and planning", detail: "New uploads and plans" },
  { key: "limits", label: "Speed and fair use", detail: "Caching and usage limits" },
];

const TITLE = "text-[2.1rem] leading-[1.1] tracking-[-0.02em] sm:text-5xl";

export function SystemStatus() {
  const { data, error, dataUpdatedAt, isPending } = useQuery(queries.health());

  if (isPending || !data)
    return (
      <>
        <h1 className={TITLE}>System status</h1>
        {error ? (
          <Notice tone="bad" className="mt-8">
            <p className="font-medium">The server cannot be reached</p>
            <p>{errorMessage(error)}</p>
          </Notice>
        ) : (
          <Loading className="mt-10" lines={3} />
        )}
      </>
    );

  return (
    <>
      <h1 className={TITLE}>
        {data.status === "ok" ? "Everything is working" : "Some things are not working"}
      </h1>
      <p className="mt-3 text-muted tabular-nums">
        Checked at {new Date(dataUpdatedAt).toLocaleTimeString()}, refreshes every 5 seconds
      </p>
      <ul className="mt-10 border-b border-line">
        {SERVICES.map((s) => {
          const up = data.services[s.key] === "up";
          return (
            <li
              key={s.key}
              className="flex items-baseline justify-between gap-6 border-t border-line py-4"
            >
              <span>
                <span className="block text-lg font-medium">{s.label}</span>
                <span className="block text-[15px] text-subtle">{s.detail}</span>
              </span>
              <span className={cx(up ? "text-muted" : "font-medium text-bad")}>
                {up ? "Working" : "Unavailable"}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 max-w-[38rem] text-[15px] text-subtle">
        The server runs on a free host that sleeps after 15 idle minutes. The first request after
        that can take up to a minute.
      </p>
    </>
  );
}
