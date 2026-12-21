const SLOW_AFTER_MS = 4_000;
const PROBE_TIMEOUT_MS = 3_000;

export type SlowKind = "busy" | "waking" | null;

let pending = 0;
let kind: SlowKind = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let probe: AbortController | undefined;
const listeners = new Set<() => void>();

function setKind(value: SlowKind) {
  if (kind === value) return;
  kind = value;
  listeners.forEach((listener) => listener());
}

async function serverAwake(signal: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch("/api/health/ready", {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]),
    });
    if (res.status === 404) return true;
    if (!res.ok) return false;
    const { ready } = (await res.json()) as { ready?: boolean };
    return ready === true;
  } catch {
    return false;
  }
}

async function becameSlow() {
  probe = new AbortController();
  const { signal } = probe;
  const awake = await serverAwake(signal);
  if (!signal.aborted && pending > 0) setKind(awake ? "busy" : "waking");
}

export async function tracked<T>(work: Promise<T>): Promise<T> {
  pending += 1;
  if (pending === 1) timer = setTimeout(() => void becameSlow(), SLOW_AFTER_MS);
  try {
    return await work;
  } finally {
    pending -= 1;
    if (pending === 0) {
      clearTimeout(timer);
      probe?.abort();
      setKind(null);
    }
  }
}

export function subscribeSlow(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const slowKind = (): SlowKind => kind;
export const notSlow = (): SlowKind => null;
