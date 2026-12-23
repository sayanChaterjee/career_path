import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbHandle } from "@careerpath/db";
import { createMatcher, matchVariants } from "../src/modules/resumes/extraction/matcher";
import { EMBEDDING_MODEL } from "@careerpath/data/embed";
import { apiTestDb, hasTestDb, seedSkills, unitVector } from "./helpers/db";
import type { Reranker, RerankItem } from "../src/modules/resumes/extraction/rerank";

describe("matchVariants", () => {
  it("keeps whole names and does not split out acronyms", () => {
    expect(matchVariants("Argo CD")).toEqual(["argo cd"]);
    expect(matchVariants("Amazon Web Services (AWS)")).toEqual([
      "amazon web services (aws)",
      "amazon web services",
      "aws",
    ]);
    expect(matchVariants("REST APIs")).toEqual(["rest apis", "rest"]);
    expect(matchVariants("Python (computer programming)")).toContain("python");
  });
});

describe.skipIf(!hasTestDb)("matcher against Postgres", () => {
  let handle: DbHandle;
  let ids: Map<string, number>;
  const embedded: string[][] = [];

  beforeAll(async () => {
    handle = await apiTestDb();
    ids = await seedSkills(handle, [
      { label: "PostgreSQL", aliases: [["Postgres", 0.95]] },
      { label: "Kubernetes", aliases: [["k8s", 0.95]] },
      { label: "continuous delivery", kind: "skill", embedding: unitVector(0) },
      { label: "Elasticsearch", embedding: unitVector(1) },
      { label: "cd" },
      { label: "Grafana Loki" },
    ]);
  });

  afterAll(async () => {
    await handle?.close();
  });

  function matcher() {
    return createMatcher({
      db: handle.db,
      trigramMin: 0.6,
      vectorMin: 0.8,
      embed: async (texts) => {
        embedded.push(texts);
        return texts.map((t) =>
          t.includes("deploy") ? unitVector(0, 384, { index: 2, weight: 0.3 }) : unitVector(5),
        );
      },
    });
  }

  it("resolves aliases exactly, whatever the case", async () => {
    const result = await matcher()(["postgres", "K8S", "PostgreSQL"]);
    expect(result.get("postgres")).toMatchObject({
      skillId: ids.get("PostgreSQL"),
      tier: "alias",
      score: 0.95,
    });
    expect(result.get("K8S")).toMatchObject({ label: "Kubernetes", tier: "alias" });
    expect(result.get("PostgreSQL")).toMatchObject({ tier: "alias", score: 1 });
  });

  it("falls back to trigram similarity for misspellings of longer names", async () => {
    const result = await matcher()(["Kubernets", "Elastic search"]);
    expect(result.get("Kubernets")).toMatchObject({ label: "Kubernetes", tier: "trigram" });
    expect(result.get("Elastic search")).toMatchObject({ label: "Elasticsearch", tier: "trigram" });
  });

  it("uses embeddings only for what the cheaper tiers missed, with a threshold", async () => {
    embedded.length = 0;
    const result = await matcher()([
      "automated deployment pipelines",
      "underwater basket weaving",
      "Postgres",
    ]);
    expect(result.get("automated deployment pipelines")).toMatchObject({
      label: "continuous delivery",
      tier: "vector",
    });
    expect(result.get("underwater basket weaving")).toMatchObject({ skillId: null, tier: "none" });
    expect(embedded).toEqual([["automated deployment pipelines", "underwater basket weaving"]]);
  });

  it("ignores embeddings made by a different model than the one embedding the query", async () => {
    await handle.pool.query(`update skills set embedding_model = 'other-model' where id = $1`, [
      ids.get("continuous delivery"),
    ]);
    const result = await matcher()(["automated deployment pipelines"]);
    await handle.pool.query(`update skills set embedding_model = $2 where id = $1`, [
      ids.get("continuous delivery"),
      EMBEDDING_MODEL,
    ]);
    expect(result.get("automated deployment pipelines")).toMatchObject({ tier: "none" });
  });

  describe("with LLM reranking", () => {
    const mention = "automated deployment pipelines";
    const reranked = (rerank: Reranker, floor = 0) =>
      createMatcher({
        db: handle.db,
        trigramMin: 0.6,
        vectorMin: 0.8,
        embed: async (texts) => texts.map(() => unitVector(0, 384, { index: 2, weight: 0.3 })),
        rerank: { rerank, floor, candidates: 2 },
      });

    it("takes the candidate the reranker picks, even below the vector threshold", async () => {
      const asked: RerankItem[][] = [];
      const result = await reranked(async (items) => {
        asked.push(items);
        return [ids.get("Elasticsearch")!];
      })([mention]);
      expect(asked[0]![0]!.options.map((o) => o.label)).toEqual([
        "continuous delivery",
        "Elasticsearch",
      ]);
      expect(result.get(mention)).toMatchObject({ label: "Elasticsearch", tier: "vector" });
    });

    it("answers nothing when the reranker rejects every candidate", async () => {
      const result = await reranked(async () => [null])([mention]);
      expect(result.get(mention)).toMatchObject({ skillId: null, tier: "none" });
    });

    it("falls back to the vector threshold when reranking fails", async () => {
      const result = await reranked(async () => null)([mention]);
      expect(result.get(mention)).toMatchObject({ label: "continuous delivery", tier: "vector" });
    });

    it("does not ask about candidates below the floor", async () => {
      let calls = 0;
      const result = await reranked(async () => {
        calls++;
        return [];
      }, 0.99)([mention]);
      expect(calls).toBe(0);
      expect(result.get(mention)).toMatchObject({ tier: "none" });
    });
  });

  it("does not map a product to a different product that shares a word", async () => {
    const result = await matcher()(["Argo CD", "Grafana"]);
    expect(result.get("Argo CD")?.label).not.toBe("cd");
    expect(result.get("Grafana")?.label).not.toBe("Grafana Loki");
  });
});
