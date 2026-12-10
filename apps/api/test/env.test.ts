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

  it("accepts the Google AI Studio key name for Gemini and parses model lists", () => {
    const env = loadEnv({
      ...base,
      GOOGLE_GENERATIVE_AI_API_KEY: "studio-key",
      GROQ_FALLBACK_MODELS: " a/b , c ",
    });
    expect(env.GEMINI_API_KEY).toBe("studio-key");
    expect(env.GROQ_FALLBACK_MODELS).toEqual(["a/b", "c"]);
    expect(env.LLM_PROVIDERS).toEqual(["groq", "gemini"]);
    expect(loadEnv({ ...base, GEMINI_API_KEY: "own" }).GEMINI_API_KEY).toBe("own");
  });
});
