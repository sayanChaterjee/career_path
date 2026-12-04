import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5433/db",
  REDIS_QUEUE_URL: "redis://localhost:6380",
  REDIS_CACHE_URL: "redis://localhost:6381",
};

describe("loadEnv", () => {
  it("applies defaults", () => {
    const env = loadEnv(base);
    expect(env.ROLE).toBe("all");
    expect(env.PORT).toBe(4000);
  });

  it("rejects an unknown ROLE with a readable message", () => {
    expect(() => loadEnv({ ...base, ROLE: "both" })).toThrow(/ROLE/);
  });

  it("requires the data store URLs", () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });
});
