"use client";

import { Check, RotateCw } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ScanBar } from "@/components/ui/mark";
import { WorkingTitle } from "@/components/ui/working";
import { cx } from "@/lib/cx";
import {
  checkServers,
  getServerStatus,
  SERVICE_LABELS,
  serversMayBeAsleep,
  subscribeServerStatus,
  type ServiceName,
} from "@/lib/servers";

const OPEN_PAGES = new Set(["/"]);
const SHOW_AFTER_MS = 900;
const TYPICAL_WAKE_MS = 60_000;
const noSubscription = () => () => {};

export function ServerGate() {
  const pathname = usePathname();
  const status = useSyncExternalStore(subscribeServerStatus, getServerStatus, getServerStatus);
  const mounted = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [now, setNow] = useState(0);

  const needsServers = !OPEN_PAGES.has(pathname);
  useEffect(() => {
    if (!needsServers) return;
    void checkServers();
    const onVisible = () => {
      if (document.visibilityState === "visible" && serversMayBeAsleep())
        void checkServers({ force: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [needsServers]);

  const waiting = status.phase !== "ready";
  useEffect(() => {
    if (!waiting) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 500);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [waiting]);

  const show =
    needsServers &&
    waiting &&
    now > 0 &&
    (status.phase !== "checking" || now - (status.askedAt ?? now) > SHOW_AFTER_MS);

  useEffect(() => {
    if (!show) return;
    const blocked = new Set<HTMLElement>();
    const block = () => {
      for (const el of document.body.children) {
        if (el instanceof HTMLElement && el.id !== "server-gate" && !blocked.has(el)) {
          el.inert = true;
          blocked.add(el);
        }
      }
    };
    block();
    const observer = new MutationObserver(block);
    observer.observe(document.body, { childList: true });
    document.getElementById("server-gate")?.focus();
    return () => {
      observer.disconnect();
      blocked.forEach((el) => (el.inert = false));
    };
  }, [show]);

  if (!mounted || !show) return null;

  const elapsed = Math.max(0, Math.round((now - (status.since ?? now)) / 1000));
  const progress = Math.min(0.95, (elapsed * 1000) / TYPICAL_WAKE_MS);
  const slow = status.phase === "slow";

  return createPortal(
    <div
      id="server-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="server-gate-title"
      aria-describedby="server-gate-text"
      tabIndex={-1}
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-ink px-5 py-10 outline-none"
    >
      <div className="now-rise w-full max-w-md">
        <p className="text-lg font-semibold">
          <span className="rounded-[3px_7px_4px_6px] bg-mark px-1.5 py-0.5 text-on-field">
            Career
          </span>
          <span className="pl-0.5">Path</span>
        </p>
        <h1
          id="server-gate-title"
          className="mt-8 text-[2rem] leading-[1.1] tracking-[-0.02em] sm:text-[2.4rem]"
        >
          <WorkingTitle>
            {status.phase === "checking" ? "Connecting to the servers" : "Starting the servers"}
          </WorkingTitle>
        </h1>
        <p id="server-gate-text" className="mt-4 text-muted">
          {slow
            ? "This is taking longer than usual. It keeps trying; you can also reload the page."
            : "The free servers sleep after 15 quiet minutes, and waking them takes about a minute. This page carries on by itself."}
        </p>

        <ul className="mt-8 border-b border-line">
          {(Object.keys(SERVICE_LABELS) as ServiceName[]).map((name) => {
            const state = status.services[name];
            return (
              <li
                key={name}
                className="flex min-h-15 items-center justify-between gap-4 border-t border-line py-3"
              >
                <span>
                  <span className={cx("block font-medium", state === "waiting" && "text-subtle")}>
                    {SERVICE_LABELS[name].label}
                  </span>
                  <span className="block text-[15px] text-subtle">
                    {SERVICE_LABELS[name].detail}
                  </span>
                </span>
                {state === "ready" ? (
                  <span className="flex items-center gap-1.5 text-[15px] text-muted">
                    <Check className="size-[18px]" strokeWidth={1.75} aria-hidden /> Ready
                  </span>
                ) : state === "starting" ? (
                  <span className="flex shrink-0 flex-col items-end gap-1.5 text-[15px] text-muted">
                    Starting
                    <ScanBar className="w-14" />
                  </span>
                ) : (
                  <span className="text-[15px] text-subtle">Waiting</span>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-7 h-1.5 overflow-hidden rounded-xs bg-elevated" aria-hidden>
          <div
            className="h-full rounded-xs bg-field transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <p role="status" className="mt-2 text-[15px] text-subtle tabular-nums">
          {status.phase === "checking"
            ? "Checking the servers"
            : `Waiting ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`}
        </p>

        {slow && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-inverse px-4 font-medium text-inverse-fg transition-opacity hover:opacity-90"
          >
            <RotateCw className="size-4" aria-hidden /> Reload
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
