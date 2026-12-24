import { z } from "zod";

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    ROLE: z.enum(["api", "worker", "all"]).default("all"),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    WEB_ORIGIN: z.url().default("http://localhost:3100"),
    INTERNAL_API_KEY: optional(z.string().min(32)),

    DATABASE_URL: z.url(),
    REDIS_QUEUE_URL: z.url(),
    REDIS_CACHE_URL: z.url(),

    BULLMQ_DRAIN_DELAY_SECONDS: z.coerce.number().int().positive().default(30),
    BULLMQ_STALLED_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),

    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),

    DATA_RAW_DIR: optional(z.string()),
    EXTRACTION_MODE: z.enum(["llm", "keyword", "hybrid"]).default("hybrid"),
    EXTRACTION_CONCURRENCY: z.coerce.number().int().positive().default(2),
    EXTRACTION_RATE_PER_MINUTE: z.coerce.number().int().positive().default(5),
    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(90_000),
    LLM_PRICES: z
      .string()
      .default("{}")
      .transform((v, ctx) => {
        try {
          return JSON.parse(v) as unknown;
        } catch {
          ctx.addIssue({ code: "custom", message: "LLM_PRICES must be JSON" });
          return z.NEVER;
        }
      })
      .pipe(
        z.record(
          z.string(),
          z.object({ input: z.number().nonnegative(), output: z.number().nonnegative() }),
        ),
      ),
    LLM_PROVIDERS: z
      .string()
      .default("groq,gemini")
      .transform((v) =>
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.enum(["gemini", "groq", "ollama"]))),
    GEMINI_API_KEY: optional(z.string()),
    GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
    GEMINI_FOR_EXTRACTION: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    GROQ_API_KEY: optional(z.string()),
    GROQ_MODEL: z.string().default("openai/gpt-oss-20b"),
    GROQ_FALLBACK_MODELS: list(z.string()).default(["openai/gpt-oss-120b"]),
    GROQ_REASONING_EFFORT: z.enum(["none", "default", "low", "medium", "high"]).default("low"),
    GROQ_DAILY_TOKENS: z.coerce.number().int().min(0).default(180_000),
    USER_DAILY_TOKENS: z.coerce.number().int().min(0).default(40_000),
    EVAL_GROQ_MODEL: z.string().default("qwen/qwen3.8-27b"),
    EVAL_GROQ_API_KEY: optional(z.string()),
    OLLAMA_BASE_URL: optional(z.url()),
    OLLAMA_MODEL: z.string().default("qwen3:4b"),
    TRIGRAM_MATCH_MIN: z.coerce.number().min(0).max(1).default(0.8),
    VECTOR_MATCH_MIN: z.coerce.number().min(0).max(1).default(0.92),
    LLM_RERANK: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    RERANK_PROVIDER: z.enum(["gemini", "groq", "ollama"]).default("gemini"),
    RERANK_FLOOR: z.coerce.number().min(0).max(1).default(0.85),
    RERANK_CANDIDATES: z.coerce.number().int().min(1).max(10).default(5),

    UPLOAD_MAX_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(2 * 1024 * 1024),
    UPLOADS_PER_HOUR: z.coerce.number().int().positive().default(10),
    UPLOADS_PER_DAY: z.coerce.number().int().positive().default(20),
    PLANS_PER_HOUR: z.coerce.number().int().positive().default(6),
    PLANS_PER_DAY: z.coerce.number().int().positive().default(12),
    PLAN_MODE: z.enum(["agent", "oneshot", "baseline", "draft"]).default("agent"),
    LANGFUSE_PUBLIC_KEY: optional(z.string()),
    LANGFUSE_SECRET_KEY: optional(z.string()),
    LANGFUSE_HOST: z.url().default("https://cloud.langfuse.com"),
    RESUME_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
    GOOGLE_CLIENT_ID: optional(z.string().min(10)),
    GOOGLE_CLIENT_SECRET: optional(z.string().min(10)),
    AUTH_ALLOWED_EMAILS: optional(
      z.string().transform((v) =>
        v
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      ),
    ),
    SESSION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    SIGN_INS_PER_HOUR: z.coerce.number().int().positive().default(30),
    TURNSTILE_SECRET_KEY: optional(z.string().min(1)),
    SIGN_UPS_PER_DAY: z.coerce.number().int().positive().default(100),
    SIGN_UPS_PER_IP_PER_DAY: z.coerce.number().int().positive().default(3),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.ROLE === "worker" || env.INTERNAL_API_KEY, {
    path: ["INTERNAL_API_KEY"],
    message: "required in production so only the web app can call the API",
  });

function list<T extends z.ZodType<string>>(item: T) {
  return z.preprocess(
    (v) =>
      typeof v === "string"
        ? v
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : v,
    z.array(item),
  );
}

function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (v === "" ? undefined : v), schema.optional());
}

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse({
    ...source,
    GEMINI_API_KEY: source.GEMINI_API_KEY || source.GOOGLE_GENERATIVE_AI_API_KEY,
  });
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}\nSee .env.example.`);
  }
  return result.data;
}
