export function noisyOr(weights: number[]): number {
  const product = weights.reduce((acc, w) => acc * (1 - Math.min(Math.max(w, 0), 1)), 1);
  return Math.round((1 - product) * 1000) / 1000;
}

export const ESSENTIAL_THRESHOLD = 0.5;
