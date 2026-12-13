export type Interval = [number, number];

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function wilson(hits: number, n: number, z = 1.96): Interval {
  if (n === 0) return [0, 0];
  const p = hits / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export function bootstrap(
  n: number,
  stat: (indices: number[]) => number,
  { iterations = 4000, seed = 7 } = {},
): Interval {
  if (n === 0) return [0, 0];
  const random = seeded(seed);
  const values: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const sample = Array.from({ length: n }, () => Math.floor(random() * n));
    values.push(stat(sample));
  }
  values.sort((a, b) => a - b);
  return [values[Math.floor(0.025 * iterations)]!, values[Math.floor(0.975 * iterations) - 1]!];
}

export const pctInterval = ([lo, hi]: Interval) =>
  `${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}%`;

export const pointsInterval = ([lo, hi]: Interval) => {
  const f = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}`;
  return `${f(lo)} to ${f(hi)} points`;
};
