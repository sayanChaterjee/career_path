import { generateText, Output } from "ai";
import { z } from "zod";
import type { LlmCandidate, ModelHooks } from "./llm";

export type RerankItem = { mention: string; options: { id: number; label: string }[] };

export type Reranker = (items: RerankItem[]) => Promise<(number | null)[] | null>;

export const RERANK_BATCH = 25;

const Answers = z.object({
  answers: z.array(z.object({ item: z.number().int(), choice: z.number().int() })),
});

const SYSTEM_PROMPT = `You link skill mentions from resumes and job ads to a skills taxonomy.
For each numbered mention you get up to five numbered options. Choose the option that describes the same skill: an option counts only if a person with the mentioned skill clearly has the option's skill. If several count, choose the most specific one. Answer 0 when no option counts; a merely related option, or one that only shares a word, does not count.
Return one answer for every mention.`;

function prompt(items: RerankItem[]): string {
  return items
    .map(
      (item, i) =>
        `Mention ${i + 1}: ${JSON.stringify(item.mention)}\n` +
        item.options.map((o, j) => `  ${j + 1}. ${o.label}`).join("\n"),
    )
    .join("\n\n");
}

async function rerankBatch(
  candidates: LlmCandidate[],
  items: RerankItem[],
  timeoutMs: number,
  hooks: ModelHooks,
): Promise<(number | null)[] | null> {
  for (const candidate of candidates) {
    try {
      const result = await generateText({
        model: candidate.languageModel,
        system: SYSTEM_PROMPT,
        prompt: prompt(items),
        output: Output.object({ schema: Answers }),
        temperature: 0,
        maxOutputTokens: 4096,
        maxRetries: 1,
        timeout: timeoutMs,
        providerOptions: {
          groq: {
            structuredOutputs: true,
            strictJsonSchema: true,
            ...(candidate.reasoningEffort ? { reasoningEffort: candidate.reasoningEffort } : {}),
          },
        },
      });
      await hooks.onSuccess?.(
        candidate,
        (result.usage.inputTokens ?? 0) + (result.usage.outputTokens ?? 0),
      );
      const chosen = new Map(result.output.answers.map((a) => [a.item, a.choice]));
      return items.map((item, i) => {
        const choice = chosen.get(i + 1);
        const option = choice ? item.options[choice - 1] : undefined;
        return option?.id ?? null;
      });
    } catch (err) {
      await hooks.onError?.(candidate, err);
    }
  }
  return null;
}

export function createLlmReranker(
  candidates: () => Promise<LlmCandidate[]> | LlmCandidate[],
  { timeoutMs = 30_000, ...hooks }: { timeoutMs?: number } & ModelHooks = {},
): Reranker {
  return async (items) => {
    const models = await candidates();
    if (models.length === 0) return null;
    const out: (number | null)[] = [];
    for (let i = 0; i < items.length; i += RERANK_BATCH) {
      const picks = await rerankBatch(models, items.slice(i, i + RERANK_BATCH), timeoutMs, hooks);
      if (!picks) return null;
      out.push(...picks);
    }
    return out;
  };
}
