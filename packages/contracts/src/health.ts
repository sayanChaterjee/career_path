import { z } from "zod";

export const DependencyStatus = z.enum(["up", "down"]);
export type DependencyStatus = z.infer<typeof DependencyStatus>;

export const DependencyCheck = z.object({
  status: DependencyStatus,
  latencyMs: z.number().nonnegative(),
  error: z.string().optional(),
});
export type DependencyCheck = z.infer<typeof DependencyCheck>;

export const HealthResponse = z.object({
  status: z.enum(["ok", "degraded"]),
  role: z.enum(["api", "worker", "all"]),
  uptimeSeconds: z.number().nonnegative(),
  checks: z.object({
    postgres: DependencyCheck,
    redisQueue: DependencyCheck,
    redisCache: DependencyCheck,
  }),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
