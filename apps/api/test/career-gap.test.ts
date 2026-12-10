import { describe, expect, it } from "vitest";
import {
  buildProfile,
  computeGap,
  fitOf,
  fitScore,
  groupRequirements,
  readinessOf,
  summarizeGap,
  isPractice,
  seniorityAllows,
  type RequirementRow,
} from "../src/modules/career/gap";

const role = {
  slug: "backend-developer",
  title: "Backend Developer",
  family: "engineering" as const,
  level: 2,
  isEntryLevel: false,
};

let nextId = 1;
const req = (
  label: string,
  importance: number,
  extra: Partial<RequirementRow> = {},
): RequirementRow => ({
  roleId: 1,
  skillId: nextId++,
  label,
  kind: "technology",
  relation: importance >= 0.5 ? "essential" : "optional",
  importance,
  sources: ["survey"],
  group: null,
  ...extra,
});

const python = req("Python", 0.7, { group: "general_purpose_language" });
const csharp = req("C#", 0.55, { group: "general_purpose_language" });
const java = req("Java", 0.44, { group: "general_purpose_language" });
const postgres = req("PostgreSQL", 0.7, { group: "relational_database" });
const sql = req("SQL", 0.75, { kind: "knowledge" });
const docker = req("Docker", 0.68);
const programming = req("computer programming", 0.55, {
  kind: "knowledge",
  sources: ["esco"],
  concrete: true,
});
const debug = req("debug software", 0.55, { kind: "skill", sources: ["esco"] });
const kafka = req("Apache Kafka", 0.3, { group: "message_broker" });
const rows = [python, csharp, java, postgres, sql, docker, programming, debug, kafka];

const labels: Record<string, string> = {
  general_purpose_language: "a general-purpose programming language",
  relational_database: "a relational database",
  message_broker: "a message broker",
};
const grouped = groupRequirements(rows, (s) => labels[s] ?? s);

const mysqlId = 900;
const goId = 901;

describe("groupRequirements", () => {
  it("separates ESCO-only abilities as practices", () => {
    expect(isPractice(debug)).toBe(true);
    expect(isPractice(programming)).toBe(false);
    expect(grouped.practices.map((p) => p.label)).toEqual(["debug software"]);
  });

  it("lists abstract ESCO topics as practices except when matching roles", () => {
    const topic = req("digital systems", 0.55, { kind: "knowledge", sources: ["esco"] });
    expect(isPractice(topic)).toBe(true);
    expect(isPractice(topic, true)).toBe(false);
    expect(isPractice({ ...topic, sources: ["esco", "manual"] })).toBe(false);
    const display = groupRequirements([sql, topic], (s) => s);
    const matching = groupRequirements([sql, topic], (s) => s, true);
    expect(display.requirements.map((r) => r.label)).toEqual(["SQL"]);
    expect(display.practices.map((p) => p.label)).toEqual(["digital systems"]);
    expect(matching.requirements.map((r) => r.label)).toEqual(["SQL", "digital systems"]);
  });

  it("merges a role's skills from one substitution group into a single any-of requirement", () => {
    const langs = grouped.requirements.find((r) => r.group === "general_purpose_language")!;
    expect(langs.label).toBe("a general-purpose programming language");
    expect(langs.relation).toBe("essential");
    expect(langs.importance).toBe(0.7);
    expect(langs.options.map((o) => o.label)).toEqual(["Python", "C#", "Java"]);
  });

  it("names a single-member group by its skill and orders essentials first", () => {
    expect(grouped.requirements.map((r) => r.label)).toEqual([
      "SQL",
      "a general-purpose programming language",
      "PostgreSQL",
      "Docker",
      "computer programming",
      "Apache Kafka",
    ]);
  });
});

describe("computeGap", () => {
  it("credits a skill, a narrower skill, and a same-group substitute differently", () => {
    const profile = buildProfile(
      [
        { skillId: java.skillId, label: "Java", group: "general_purpose_language" },
        { skillId: mysqlId, label: "MySQL", group: "relational_database" },
        { skillId: goId, label: "Go", group: "general_purpose_language" },
      ],
      [
        { skillId: java.skillId, ancestorId: programming.skillId },
        { skillId: mysqlId, ancestorId: sql.skillId },
      ],
    );
    const gap = computeGap(role, grouped, profile, { transferCredit: 0.5 });
    const status = Object.fromEntries(gap.items.map((i) => [i.label, i.status]));
    expect(status).toEqual({
      SQL: "met",
      "a general-purpose programming language": "met",
      PostgreSQL: "transferable",
      Docker: "missing",
      "computer programming": "met",
      "Apache Kafka": "missing",
    });
    const langs = gap.items.find((i) => i.group === "general_purpose_language")!;
    expect(langs.evidence.map((e) => e.label)).toEqual(["Java"]);
    expect(gap.items.find((i) => i.label === "PostgreSQL")!.evidence).toEqual([
      { skillId: mysqlId, label: "MySQL" },
    ]);
    expect(gap.essential).toEqual({ met: 3, transferable: 1, missing: 1 });
    const total = 0.75 + 0.7 + 0.7 + 0.68 + 0.55;
    expect(gap.readiness).toBeCloseTo((0.75 + 0.7 + 0.35 + 0.55) / total, 3);
    expect(gap.practices).toEqual([
      { skillId: debug.skillId, label: "debug software", importance: 0.55, evidenced: false },
    ]);
  });

  it("is zero for an empty profile and one when every essential is met", () => {
    expect(computeGap(role, grouped, buildProfile([], []), { transferCredit: 0.5 }).readiness).toBe(
      0,
    );
    const all = buildProfile(
      [python, postgres, sql, docker, programming].map((r) => ({
        skillId: r.skillId,
        label: r.label,
        group: r.group,
      })),
      [],
    );
    const gap = computeGap(role, grouped, all, { transferCredit: 0.5 });
    expect(gap.readiness).toBe(1);
    expect(gap.essential.missing).toBe(0);
  });
});

describe("summarizeGap", () => {
  it("scores every profile exactly as the full gap does", () => {
    const profiles = [
      buildProfile([], []),
      buildProfile([{ skillId: goId, label: "Go", group: "general_purpose_language" }], []),
      buildProfile(
        [
          { skillId: mysqlId, label: "MySQL", group: "relational_database" },
          { skillId: java.skillId, label: "Java", group: "general_purpose_language" },
        ],
        [{ skillId: mysqlId, ancestorId: sql.skillId }],
      ),
      buildProfile(
        rows.map((r) => ({ skillId: r.skillId, label: r.label, group: r.group })),
        [],
      ),
    ];
    for (const profile of profiles) {
      const gap = computeGap(role, grouped, profile, { transferCredit: 0.5 });
      const summary = summarizeGap(grouped, profile, 0.5);
      expect(readinessOf(summary)).toBe(gap.readiness);
      expect(summary.missing).toBe(gap.essential.missing);
      for (const prior of [0, 0.5, 2]) expect(fitOf(summary, prior)).toBe(fitScore(gap, prior));
    }
  });
});

describe("seniorityAllows", () => {
  const junior = { title: "Junior Software Developer", level: 1 };
  const tester = { title: "QA Tester", level: 1 };
  const backend = { title: "Backend Developer", level: 2 };
  const architect = { title: "Software Architect", level: 3 };

  it("keeps senior titles off junior roles and junior titles off architect or manager levels", () => {
    expect(seniorityAllows("Senior Software Engineer", junior)).toBe(false);
    expect(seniorityAllows("Senior Test Engineer", tester)).toBe(true);
    expect(seniorityAllows("Graduate Engineer", architect)).toBe(false);
    expect(seniorityAllows("Graduate Engineer", backend)).toBe(true);
    expect(seniorityAllows(null, junior)).toBe(true);
  });
});
