import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { LlmCandidate } from "../../src/modules/resumes/extraction/llm";

const usage = {
  inputTokens: { total: 900, noCache: 900, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 300, text: 300, reasoning: 0 },
};

export function jsonModel(payload: unknown, modelId = "mock-json"): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    modelId,
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(payload) }],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      warnings: [],
    }),
  });
}

export function failingModel(status: number, modelId = "mock-fail"): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    modelId,
    doGenerate: async () => {
      throw new APICallError({
        message: `status ${status}`,
        url: "http://mock",
        requestBodyValues: {},
        statusCode: status,
        isRetryable: status === 429 || status >= 500,
      });
    },
  });
}

export function candidate(
  model: MockLanguageModelV4,
  provider: LlmCandidate["provider"] = "gemini",
): LlmCandidate {
  return { provider, model: model.modelId, languageModel: model };
}
