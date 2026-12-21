export type ServiceName = "web" | "api" | "data";
export type ServiceState = "ready" | "starting" | "waiting";
export type Phase = "checking" | "ready" | "starting" | "slow";

export type ServerStatus = {
  phase: Phase;
  services: Record<ServiceName, ServiceState>;
  since: number | null;
  askedAt: number | null;
};

export const SERVICE_LABELS: Record<ServiceName, { label: string; detail: string }> = {
  web: { label: "Website", detail: "Pages and design" },
  api: { label: "Application server", detail: "Sign-in, uploads and plans" },
  data: { label: "Database, queue and cache", detail: "Your resumes, skills and plans" },
};

const POLL_MS = 2_500;
const REQUEST_TIMEOUT_MS = 8_000;
const SLOW_AFTER_MS = 120_000;
const FRESH_MS = 60_000;
const STALE_MS = 10 * 60_000;
const READY_AT_KEY = "cp:serversReadyAt";
export const SERVERS_READY_EVENT = "cp:servers-ready";

const allReady = { web: "ready", api: "ready", data: "ready" } as const;
let status: ServerStatus = {
  phase: "checking",
  services: { web: "ready", api: "waiting", data: "waiting" },
  since: null,
  askedAt: null,
};
const listeners = new Set<() => void>();

const set = (next: Partial<ServerStatus>) => {
  status = { ...status, ...next };
  listeners.forEach((listener) => listener());
};
export const getServerStatus = () => status;
export const subscribeServerStatus = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const readyAt = () => {
  try {
    return Number(sessionStorage.getItem(READY_AT_KEY) || 0);
  } catch {
    return 0;
  }
};
const rememberReady = (at: number) => {
  try {
    sessionStorage.setItem(READY_AT_KEY, String(at));
  } catch {}
};

async function ask(): Promise<Record<ServiceName, ServiceState>> {
  try {
    const res = await fetch("/api/health/ready", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 404) return allReady;
    if (res.ok) {
      const { ready } = (await res.json()) as { ready?: boolean };
      return { web: "ready", api: "ready", data: ready ? "ready" : "starting" };
    }
  } catch {}
  return { web: "ready", api: "starting", data: "waiting" };
}

let polling = false;

export async function checkServers({ force = false } = {}) {
  if (polling) return;
  if (!force && Date.now() - readyAt() < FRESH_MS) {
    set({ phase: "ready", services: allReady });
    return;
  }
  polling = true;
  set({ askedAt: Date.now() });
  try {
    for (;;) {
      const services = await ask();
      const now = Date.now();
      if (Object.values(services).every((s) => s === "ready")) {
        rememberReady(now);
        const waited = status.since !== null;
        set({ phase: "ready", services, since: null });
        if (waited) window.dispatchEvent(new Event(SERVERS_READY_EVENT));
        return;
      }
      const since = status.since ?? now;
      set({ phase: now - since > SLOW_AFTER_MS ? "slow" : "starting", services, since });
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } finally {
    polling = false;
  }
}

export const serversMayBeAsleep = () => Date.now() - readyAt() > STALE_MS;
