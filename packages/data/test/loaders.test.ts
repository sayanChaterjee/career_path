import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadEsco, loadOnet, loadSurvey, loadWikidata } from "../src/import/loaders";

const raw = fileURLToPath(new URL("./fixtures/raw", import.meta.url));

describe("loadEsco", () => {
  it("reads multi-line alt labels and skips non-released concepts", async () => {
    const esco = await loadEsco(raw);
    expect(esco.skills).toHaveLength(1);
    expect(esco.skills[0]).toMatchObject({
      label: "computer vision",
      kind: "knowledge",
      altLabels: ["TensorFlow", "image recognition"],
    });
    expect(esco.digitalUris.has(esco.skills[0]!.uri)).toBe(true);
  });

  it("keeps only skill-to-skill links from the skill hierarchy", async () => {
    const esco = await loadEsco(raw);
    expect(esco.skillBroader).toEqual([
      {
        narrower: "http://data.europa.eu/esco/skill/cv",
        broader: "http://data.europa.eu/esco/skill/ai",
      },
    ]);
  });

  it("keeps only occupation-to-occupation broader links", async () => {
    const esco = await loadEsco(raw);
    expect(esco.occupationBroader).toEqual([]);
    expect(esco.occupationSkills.get("http://data.europa.eu/esco/occupation/cve")).toEqual([
      { skillUri: "http://data.europa.eu/esco/skill/cv", relation: "essential" },
    ]);
  });
});

describe("loadOnet", () => {
  it("reads tab-separated files with stray quotes", async () => {
    const onet = await loadOnet(raw);
    expect(onet.titles.get("15-1252.00")).toBe("Software Developers");
    expect(onet.software.get("15-1252.00")).toEqual([
      { name: 'Apache "Kafka"', category: "Development environment software", hot: true },
    ]);
    expect(onet.related).toEqual([{ from: "15-1252.00", to: "15-1299.08", tier: "Primary-Short" }]);
  });
});

describe("loadWikidata", () => {
  it("parses ids, aliases and decodes Stack Overflow tags, sorted by Q number", async () => {
    const items = await loadWikidata(raw);
    expect(items.map((i) => i.id)).toEqual(["Q2370", "Q22661306"]);
    expect(items[0]?.stackoverflowTag).toBe("c#");
    expect(items[1]?.aliases).toEqual(["container orchestrator", "K8s"]);
  });
});

describe("loadSurvey", () => {
  it("counts each technology once per respondent and skips people who named none", async () => {
    const survey = await loadSurvey(raw);
    expect(survey.totalRespondents).toBe(2);
    const backend = survey.roles.get("Developer, back-end")!;
    expect(backend.respondents).toBe(2);
    expect(backend.counts.get("Go")).toBe(2);
    expect(backend.counts.get("PostgreSQL")).toBe(1);
    expect(survey.roles.has("Student")).toBe(false);
  });
});
