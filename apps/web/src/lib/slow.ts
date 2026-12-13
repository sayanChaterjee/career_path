const SLOW_AFTER_MS = 4_000;

let pending = 0;
let slow = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setSlow(value: boolean) {
  if (slow === value) return;
  slow = value;
  listeners.forEach((listener) => listener());
}

export async function tracked<T>(work: Promise<T>): Promise<T> {
  pending += 1;
  if (pending === 1) timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
  try {
    return await work;
  } finally {
    pending -= 1;
    if (pending === 0) {
      clearTimeout(timer);
      setSlow(false);
    }
  }
}

export function subscribeSlow(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const isSlow = () => slow;
export const notSlow = () => false;
