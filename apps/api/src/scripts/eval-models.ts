import type { Env } from "../config/env";
import { configuredModels, type LlmCandidate } from "../modules/resumes/extraction/llm";

export function evalModels(env: Env, args: string[]): LlmCandidate[] {
  const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
  const provider = flag("provider") ?? "groq";
  if (provider !== "groq" && provider !== "gemini")
    throw new Error(`--provider must be groq or gemini, not ${provider}`);
  const model = flag("model") ?? (provider === "groq" ? env.EVAL_GROQ_MODEL : env.GEMINI_MODEL);
  const production = new Set([env.GROQ_MODEL, ...env.GROQ_FALLBACK_MODELS]);
  if (
    provider === "groq" &&
    !env.EVAL_GROQ_API_KEY &&
    production.has(model) &&
    !args.includes("--production-model")
  )
    throw new Error(
      `${model} is also a production model, so an eval would spend the live site's quota. Choose a spare model, set EVAL_GROQ_API_KEY to another account, or pass --production-model to do it anyway.`,
    );
  const models = configuredModels({
    ...env,
    LLM_PROVIDERS: [provider],
    GROQ_API_KEY: env.EVAL_GROQ_API_KEY ?? env.GROQ_API_KEY,
    GROQ_MODEL: provider === "groq" ? model : env.GROQ_MODEL,
    GEMINI_MODEL: provider === "gemini" ? model : env.GEMINI_MODEL,
    GROQ_FALLBACK_MODELS: [],
  });
  console.log(`eval model: ${models.map((m) => `${m.provider}/${m.model}`).join(", ") || "none"}`);
  return models;
}
