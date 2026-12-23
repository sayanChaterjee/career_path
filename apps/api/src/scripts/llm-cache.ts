import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import type { LlmCandidate } from "../modules/resumes/extraction/llm";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function llmCache(dir: string, model: string, tokensPerMinute = 0): LanguageModelMiddleware {
  mkdirSync(dir, { recursive: true });
  return {
    specificationVersion: "v4",
    wrapGenerate: async ({ doGenerate, params }) => {
      const key = createHash("sha256")
        .update(
          JSON.stringify([
            model,
            params.prompt,
            params.responseFormat ?? null,
            params.temperature ?? null,
          ]),
        )
        .digest("hex");
      const file = join(dir, `${key}.json`);
      if (existsSync(file)) {
        const cached = JSON.parse(readFileSync(file, "utf8"));
        if (cached.response?.timestamp)
          cached.response.timestamp = new Date(cached.response.timestamp);
        return cached;
      }
      const result = await doGenerate();
      writeFileSync(file, JSON.stringify(result));
      if (tokensPerMinute > 0) {
        const usage = result.usage as {
          inputTokens?: { total?: number } | number;
          outputTokens?: { total?: number } | number;
        };
        const count = (u: { total?: number } | number | undefined) =>
          typeof u === "number" ? u : (u?.total ?? 0);
        const tokens = count(usage.inputTokens) + count(usage.outputTokens);
        await sleep((tokens / tokensPerMinute) * 60_000);
      }
      return result;
    },
  };
}

export function cached(models: LlmCandidate[], dir: string, tokensPerMinute = 0): LlmCandidate[] {
  return models.map((m) => ({
    ...m,
    languageModel: wrapLanguageModel({
      model: m.languageModel as never,
      middleware: llmCache(dir, m.model, tokensPerMinute),
    }),
  }));
}
