import { resolve } from "node:path";
import type { Redis } from "ioredis";
import type { Database } from "@careerpath/db";
import { embedTexts } from "@careerpath/data/embed";
import type { Env } from "../../../config/env";
import { loadDictionary, type KeywordDictionary } from "./keyword";
import type { ModelPool } from "../../llm/pool";
import { configuredModels, type LlmCandidate } from "./llm";
import { createMatcher, type RerankOptions } from "./matcher";
import { createLlmReranker } from "./rerank";
import type { PipelineDeps } from "./pipeline";

export function dataRawDir(env: Pick<Env, "DATA_RAW_DIR">): string {
  return env.DATA_RAW_DIR ?? resolve(process.cwd(), "../../data/raw");
}

type RerankWith = { models: LlmCandidate[]; pool: ModelPool };

function rerankFor(env: Env, rerankWith?: RerankWith): RerankOptions | undefined {
  const models = rerankWith?.models.filter((m) => m.provider === env.RERANK_PROVIDER) ?? [];
  if (!env.LLM_RERANK || !rerankWith || models.length === 0) return undefined;
  const { pool } = rerankWith;
  return {
    rerank: createLlmReranker(() => pool.available(models), {
      onError: (m, err) => pool.failed(m, err),
      onSuccess: (m, tokens) => pool.succeeded(m, tokens),
    }),
    floor: env.RERANK_FLOOR,
    candidates: env.RERANK_CANDIDATES,
  };
}

export function createPipelineDeps(
  env: Env,
  db: Database,
  cache?: Redis,
  rerankWith?: RerankWith,
): Omit<PipelineDeps, "allowKeywordFallback" | "onStage"> {
  const raw = dataRawDir(env);
  const rerank = rerankFor(env, rerankWith);
  let dictionary: { value: Promise<KeywordDictionary>; at: number } | undefined;

  return {
    mode: env.EXTRACTION_MODE,
    llm: configuredModels(env),
    llmTimeoutMs: env.LLM_TIMEOUT_MS,
    dictionary: () => {
      if (!dictionary || Date.now() - dictionary.at > 10 * 60_000) {
        const value = loadDictionary(db);
        value.catch(() => {
          dictionary = undefined;
        });
        dictionary = { value, at: Date.now() };
      }
      return dictionary.value;
    },
    matcher: createMatcher({
      db,
      cache,
      embed: (texts) => embedTexts(raw, texts),
      trigramMin: env.TRIGRAM_MATCH_MIN,
      vectorMin: env.VECTOR_MATCH_MIN,
      rerank,
    }),
  };
}
