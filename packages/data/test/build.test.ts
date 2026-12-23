import { describe, expect, it } from "vitest";
import { buildTaxonomy, plainWords, skillOverlap, type BuiltTaxonomy } from "../src/import/build";
import { fixtureOptions, fixtureSeeds, fixtureSources } from "./fixtures/sources";

const build = (mutate?: (s: ReturnType<typeof fixtureSeeds>) => void) => {
  const seeds = fixtureSeeds();
  mutate?.(seeds);
  return buildTaxonomy(fixtureSources(), seeds, fixtureOptions);
};

const skillsOf = (built: BuiltTaxonomy, role: string) => {
  const labels = new Map(built.skills.map((s) => [s.sourceKey, s.label]));
  return built.roleSkills
    .filter((r) => r.roleSlug === role)
    .map((r) => ({ ...r, label: labels.get(r.skillKey)! }));
};

describe("buildTaxonomy: skills", () => {
  const built = build();

  it("tags skills with their substitution group", () => {
    const group = (label: string) => built.skills.find((s) => s.label === label)?.substitutionGroup;
    expect(group("PostgreSQL")).toBe("relational_database");
    expect(group("Docker")).toBe("container");
    expect(group("Kubernetes")).toBe("container");
    expect(group("SQL")).toBeNull();
  });

  it("rejects a group skill the taxonomy lacks or one already in another group", () => {
    expect(() =>
      build((s) => s.groups!.push({ slug: "x", label: "x", skills: ["Nonexistent Tool"] })),
    ).toThrow(/not found/);
    expect(() =>
      build((s) => s.groups!.push({ slug: "x", label: "x", skills: ["PostgreSQL"] })),
    ).toThrow(/already in relational_database/);
  });

  it("links group members to the skills a group implies", () => {
    const seeds = (s: ReturnType<typeof fixtureSeeds>) => {
      s.groups![0]!.implies = ["SQL"];
    };
    const b = build(seeds);
    const key = (label: string) => b.skills.find((s) => s.label === label)!.sourceKey;
    expect(b.skillBroader).toContainEqual({ skillKey: key("PostgreSQL"), broaderKey: key("SQL") });
    expect(b.skillBroader.filter((l) => l.skillKey === key("PostgreSQL"))).toHaveLength(1);
  });

  it("gives roles their seed titles and titles of ESCO occupations no other role shares", () => {
    const b = build((s) => {
      s.titles = { "backend-developer": ["Backend Engineer", "Software Engineer"] };
    });
    const titles = (slug: string) =>
      b.roles.find((r) => r.slug === slug)!.titles.map((t) => `${t.title} (${t.source})`);
    expect(titles("backend-developer")).toEqual([
      "Backend Developer (seed)",
      "Backend Engineer (seed)",
      "Software Engineer (seed)",
    ]);
    expect(titles("software-architect")).toEqual([
      "Software Architect (seed)",
      "solution architect (esco)",
    ]);
    expect(titles("qa-tester")).toContain("tester (esco)");
    expect(titles("qa-tester")).not.toContain("software engineer (esco)");
  });

  it("keeps ESCO skill hierarchy links between known skills", () => {
    const key = (label: string) => built.skills.find((s) => s.label === label)!.sourceKey;
    expect(built.skillBroader).toEqual([
      { skillKey: key("Python (computer programming)"), broaderKey: key("computer programming") },
      { skillKey: key("PostgreSQL"), broaderKey: key("SQL") },
    ]);
  });

  it("merges a Wikidata technology into the matching ESCO digital skill", () => {
    const pg = built.skills.filter((s) => s.label === "PostgreSQL");
    expect(pg).toHaveLength(1);
    expect(pg[0]).toMatchObject({ escoUri: expect.stringContaining("/pg"), wikidataId: "Q192490" });
  });

  it("keeps TensorFlow as its own technology instead of ESCO's 'computer vision' alias", () => {
    const tf = built.skills.find((s) => s.label === "TensorFlow");
    expect(tf?.kind).toBe("technology");
    const aliases = built.aliases.filter((a) => a.aliasNormalized === "tensorflow");
    const best = aliases.sort((a, b) => b.confidence - a.confidence)[0];
    expect(best?.sourceKey).toBe(tf?.sourceKey);
  });

  it("creates a technology for survey answers no source knows", () => {
    expect(built.skills.some((s) => s.sourceKey === "survey:amazon web services (aws)")).toBe(true);
  });

  it("applies manual aliases, including to skills created later in the build", () => {
    const aws = built.aliases.find((a) => a.aliasNormalized === "aws" && a.source === "manual");
    expect(aws?.sourceKey).toBe("survey:amazon web services (aws)");
    expect(
      built.aliases.some((a) => a.aliasNormalized === "postgres" && a.source === "manual"),
    ).toBe(true);
  });
});

describe("buildTaxonomy: reviewed merges", () => {
  const tf = { from: "wd:Q21447895", label: "TensorFlow", into: "computer vision" };
  const aws = { from: "survey:amazon web services (aws)", label: "Amazon Web Services (AWS)", into: "SQL" };

  it("folds a duplicate into its ESCO skill, keeping its aliases and identifiers", () => {
    const b = build((s) => (s.merges = [tf]));
    expect(b.skills.some((s) => s.sourceKey === tf.from)).toBe(false);
    const cv = b.skills.find((s) => s.label === "computer vision")!;
    expect(cv).toMatchObject({ wikidataId: "Q21447895", stackoverflowTag: "tensorflow" });
    const best = b.aliases
      .filter((a) => a.aliasNormalized === "tensorflow")
      .sort((x, y) => y.confidence - x.confidence)[0];
    expect(best?.sourceKey).toBe(cv.sourceKey);
    expect(b.merges).toEqual([{ from: tf.from, into: cv.sourceKey }]);
    expect(b.stats).toMatchObject({ merges_applied: 1, merges_unused: 0 });
  });

  it("moves role links of a merged skill onto the surviving skill", () => {
    const before = skillsOf(build(), "backend-developer").find((r) => r.skillKey === aws.from);
    expect(before).toBeDefined();
    const b = build((s) => (s.merges = [aws]));
    const keys = b.roleSkills.filter((r) => r.roleSlug === "backend-developer").map((r) => r.skillKey);
    expect(keys).not.toContain(aws.from);
    const sql = b.skills.find((s) => s.label === "SQL")!.sourceKey;
    expect(keys.filter((k) => k === sql)).toHaveLength(1);
  });

  it("does not merge when the duplicate's label changed upstream", () => {
    const b = build((s) => (s.merges = [{ ...tf, label: "TensorFlow 2" }]));
    expect(b.skills.some((s) => s.sourceKey === tf.from)).toBe(true);
    expect(b.stats).toMatchObject({ merges_applied: 0, merges_unused: 1, merges_label_changed: 1 });
  });

  it("fails when the ESCO skill to merge into does not exist", () => {
    expect(() => build((s) => (s.merges = [{ ...tf, into: "no such skill" }]))).toThrow(
      /matches 0/,
    );
  });
});

describe("buildTaxonomy: Stack Overflow tags", () => {
  const built = buildTaxonomy(fixtureSources(), fixtureSeeds(), fixtureOptions);
  const skill = (label: string) => built.skills.find((s) => s.label === label);
  const aliasesOf = (key: string) =>
    built.aliases.filter((a) => a.sourceKey === key).map((a) => a.aliasNormalized);

  it("creates technologies the other sources lack, spelled as their tag wiki spells them", () => {
    expect(skill("Grafana")).toMatchObject({
      kind: "technology",
      stackoverflowTag: "grafana",
      sourceKey: "so:grafana",
    });
    const jmeter = skill("Apache JMeter")!;
    expect(aliasesOf(jmeter.sourceKey)).toEqual(
      expect.arrayContaining(["jmeter", "apache jmeter"]),
    );
  });

  it("adds aliases to an existing skill instead of duplicating it", () => {
    const pg = built.skills.filter((s) => s.label === "PostgreSQL" || s.label === "Postgres");
    expect(pg).toHaveLength(1);
    expect(aliasesOf(pg[0]!.sourceKey)).toContain("postgres");
  });

  it("skips concepts, covered tags, version tags with a base tag, and tags without an excerpt", () => {
    expect(skill("string")).toBeUndefined();
    expect(built.skills.filter((s) => s.stackoverflowTag?.startsWith("grafana"))).toHaveLength(1);
    expect(built.skills.find((s) => s.stackoverflowTag === "mlflow")).toBeUndefined();
    expect(built.stats).toMatchObject({
      so_created: 4,
      so_merged: 1,
      so_skipped: 2,
      so_without_excerpt: 1,
    });
  });

  it("only merges into technologies or digital skills, and never through a platform prefix", () => {
    expect(skill("Transformers")).toMatchObject({ sourceKey: "so:transformers" });
    expect(built.aliases.some((a) => a.aliasNormalized === "react postgresql")).toBe(false);
    expect(skill("LabVIEW")).toMatchObject({ sourceKey: "so:labview" });
  });
});

describe("buildTaxonomy: role skills", () => {
  const built = build();
  const backend = skillsOf(built, "backend-developer");

  it("drops office and graphics tools from engineering roles", () => {
    const labels = backend.map((s) => s.label);
    expect(labels).not.toContain("Adobe Photoshop");
    expect(labels).not.toContain("Microsoft Excel");
  });

  it("ignores O*NET tools that are not hot technologies", () => {
    expect(backend.map((s) => s.label)).not.toContain("Obscure Tool");
  });

  it("applies excludeSkills", () => {
    expect(backend.map((s) => s.label)).not.toContain("technical drawings");
  });

  it("makes corroborated skills essential and records where they came from", () => {
    const pg = backend.find((s) => s.label === "PostgreSQL")!;
    expect(pg.relation).toBe("essential");
    expect(pg.sources).toEqual(["onet", "survey"]);
    expect(pg.evidence.survey).toBe(0.75);
  });

  it("keeps a non-digital ESCO essential optional when survey data exists", () => {
    expect(backend.find((s) => s.label === "apply for research funding")?.relation).toBe(
      "optional",
    );
  });

  it("ignores survey data for roles below the respondent threshold", () => {
    const qa = skillsOf(built, "qa-tester");
    expect(qa.some((s) => s.sources.includes("survey"))).toBe(false);
  });

  it("gives every importance a value in (0, 1]", () => {
    for (const r of built.roleSkills) {
      expect(r.importance).toBeGreaterThan(0);
      expect(r.importance).toBeLessThanOrEqual(1);
    }
  });
});

describe("buildTaxonomy: transitions", () => {
  const built = build();
  const edge = (from: string, to: string) =>
    built.transitions.find((t) => t.from === from && t.to === to);

  it("keeps manual moves", () => {
    expect(edge("junior-software-developer", "backend-developer")?.sources).toContain("manual");
  });

  it("derives moves from O*NET related occupations", () => {
    expect(edge("backend-developer", "software-architect")?.sources).toContain("onet_related");
  });

  it("never derives a move into an entry-level role", () => {
    expect(edge("backend-developer", "junior-software-developer")).toBeUndefined();
  });

  it("never derives a move that skips a seniority level", () => {
    const built = build((s) => {
      s.roles.find((r) => r.slug === "software-architect")!.level = 3;
      s.roles.find((r) => r.slug === "backend-developer")!.onet.push("15-1251.00");
    });
    const level = new Map(built.roles.map((r) => [r.slug, r.level]));
    for (const t of built.transitions.filter((t) => !t.sources.includes("manual"))) {
      expect(level.get(t.to)! - level.get(t.from)!).toBeLessThanOrEqual(1);
      expect(level.get(t.to)! - level.get(t.from)!).toBeGreaterThanOrEqual(0);
    }
    expect(
      built.transitions.find(
        (t) => t.from === "junior-software-developer" && t.to === "software-architect",
      ),
    ).toBeUndefined();
  });

  it("never creates self-loops", () => {
    expect(built.transitions.every((t) => t.from !== t.to)).toBe(true);
  });
});

describe("buildTaxonomy: seed validation", () => {
  it("fails on an unknown ESCO occupation", () => {
    expect(() => build((s) => void (s.roles[0]!.esco = ["no such job"]))).toThrow(
      /ESCO occupation "no such job"/,
    );
  });

  it("fails on an unknown O*NET code", () => {
    expect(() => build((s) => void (s.roles[0]!.onet = ["99-9999.99"]))).toThrow(/O\*NET code/);
  });

  it("fails on an unknown survey role", () => {
    expect(() => build((s) => void (s.roles[0]!.survey = ["Wizard"]))).toThrow(
      /survey role "Wizard"/,
    );
  });

  it("fails on a transition to an unknown role", () => {
    expect(() =>
      build((s) => void s.transitions.push({ from: "qa-tester", to: "ghost", strength: 0.5 })),
    ).toThrow(/unknown role ghost/);
  });
});

describe("buildTaxonomy: plain English words", () => {
  const sources = fixtureSources();
  sources.esco.skills[0]!.description = "Make a payment, make a payment and make another payment.";
  sources.wikidata.push(
    { id: "Q1148747", label: "payment", aliases: [], stackoverflowTag: "payment", typed: false },
    { id: "Q300867", label: "make", aliases: [], stackoverflowTag: "makefile", typed: true },
  );
  const built = buildTaxonomy(sources, fixtureSeeds(), fixtureOptions);

  it("counts words used in lowercase at least three times", () => {
    expect([...plainWords(["a payment and a payment", "the payment, Payment"])]).toEqual([
      "payment",
    ]);
  });

  it("skips a Wikidata item named by a plain word unless Wikidata types it as technology", () => {
    expect(built.skills.some((s) => s.wikidataId === "Q1148747")).toBe(false);
    expect(built.skills.some((s) => s.wikidataId === "Q300867")).toBe(true);
    expect(built.stats.wikidata_plain_words_skipped).toBe(1);
  });
});

describe("skillOverlap", () => {
  it("is the Jaccard index of two essential skill sets", () => {
    expect(skillOverlap(new Set(["a", "b", "c"]), new Set(["b", "c", "d"]))).toBe(0.5);
    expect(skillOverlap(new Set(["a"]), undefined)).toBe(0);
  });
});
