import type { Env } from "../config/env";
import { configuredModels, type LlmCandidate } from "../modules/resumes/extraction/llm";

export function evalModels(env: Env, args: string[]): LlmCandidate[] {
  const production = new Set([env.GROQ_MODEL, ...env.GROQ_FALLBACK_MODELS]);
  if (production.has(env.EVAL_GROQ_MODEL) && !args.includes("--production-model"))
    throw new Error(
      `EVAL_GROQ_MODEL (${env.EVAL_GROQ_MODEL}) is also a production model, so an eval would spend the live site's quota. Choose a spare model, or pass --production-model to do it anyway.`,
    );
  const models = configuredModels({
    ...env,
    LLM_PROVIDERS: ["groq"],
    GROQ_API_KEY: env.EVAL_GROQ_API_KEY ?? env.GROQ_API_KEY,
    GROQ_MODEL: env.EVAL_GROQ_MODEL,
    GROQ_FALLBACK_MODELS: [],
  });
  console.log(`eval model: ${models.map((m) => `${m.provider}/${m.model}`).join(", ") || "none"}`);
  return models;
}
