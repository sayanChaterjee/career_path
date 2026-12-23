import { describe, expect, it } from "vitest";
import { createLlmReranker, RERANK_BATCH } from "../src/modules/resumes/extraction/rerank";
import { failingModel, jsonModel } from "./helpers/llm";

const candidate = (languageModel: ReturnType<typeof jsonModel>) => ({
  provider: "groq" as const,
  model: languageModel.modelId,
  languageModel,
});

const items = [
  {
    mention: "k8s",
    options: [
      { id: 10, label: "Kubernetes" },
      { id: 11, label: "container orchestration" },
    ],
  },
  { mention: "teamwork", options: [{ id: 20, label: "Microsoft Teams" }] },
  { mention: "postgres", options: [{ id: 30, label: "PostgreSQL" }] },
];

describe("createLlmReranker", () => {
  it("maps each numbered choice to its option, and 0, a missing answer or a bad number to none", async () => {
    const model = jsonModel({
      answers: [
        { item: 1, choice: 1 },
        { item: 2, choice: 0 },
        { item: 3, choice: 7 },
      ],
    });
    expect(await createLlmReranker(() => [candidate(model)])(items)).toEqual([10, null, null]);
  });

  it("tries the next model when one fails, and reports failure when every model fails", async () => {
    const ok = jsonModel({ answers: [{ item: 1, choice: 2 }] });
    const errors: string[] = [];
    const rerank = createLlmReranker(() => [candidate(failingModel(429)), candidate(ok)], {
      onError: (c) => {
        errors.push(c.model);
      },
    });
    expect(await rerank(items.slice(0, 1))).toEqual([11]);
    expect(errors).toEqual(["mock-fail"]);
    expect(await createLlmReranker(() => [candidate(failingModel(500))])(items)).toBeNull();
    expect(await createLlmReranker(() => [])(items)).toBeNull();
  });

  it("asks in batches", async () => {
    let calls = 0;
    const model = jsonModel({ answers: [] });
    const counting = { ...candidate(model) };
    const original = model.doGenerate.bind(model);
    model.doGenerate = async (options) => {
      calls++;
      return original(options);
    };
    const many = Array.from({ length: RERANK_BATCH + 1 }, () => items[0]!);
    const picks = await createLlmReranker(() => [counting])(many);
    expect(calls).toBe(2);
    expect(picks).toHaveLength(RERANK_BATCH + 1);
  });
});
