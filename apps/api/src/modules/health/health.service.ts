import type { DependencyCheck } from "@careerpath/contracts";

/** A named probe that resolves when the dependency answers. */
export type Probe = () => Promise<unknown>;

export interface HealthProbes {
  postgres: Probe;
  redisQueue: Probe;
  redisCache: Probe;
}

const PROBE_TIMEOUT_MS = 2_000;

async function runProbe(probe: Probe): Promise<DependencyCheck> {
  const started = performance.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`timed out after ${PROBE_TIMEOUT_MS}ms`)),
          PROBE_TIMEOUT_MS,
        );
      }),
    ]);
    return { status: "up", latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    return {
      status: "down",
      latencyMs: Math.round(performance.now() - started),
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkDependencies(probes: HealthProbes) {
  const [postgres, redisQueue, redisCache] = await Promise.all([
    runProbe(probes.postgres),
    runProbe(probes.redisQueue),
    runProbe(probes.redisCache),
  ]);
  return { postgres, redisQueue, redisCache };
}
