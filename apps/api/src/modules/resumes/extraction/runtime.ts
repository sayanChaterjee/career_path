import { resolve } from "node:path";
import type { Redis } from "ioredis";
import type { Database } from "@careerpath/db";
import { embedTexts } from "@careerpath/data/embed";
import type { Env } from "../../../config/env";
import { loadDictionary, type KeywordDictionary } from "./keyword";
import { configuredModels } from "./llm";
import { createMatcher } from "./matcher";
import type { PipelineDeps } from "./pipeline";

export function dataRawDir(env: Pick<Env, "DATA_RAW_DIR">): string {
  return env.DATA_RAW_DIR ?? resolve(process.cwd(), "../../data/raw");
}

export function createPipelineDeps(
  env: Env,
  db: Database,
  cache?: Redis,
): Omit<PipelineDeps, "allowKeywordFallback" | "onStage"> {
  const raw = dataRawDir(env);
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
    }),
  };
}
