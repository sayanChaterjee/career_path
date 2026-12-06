import { existsSync } from "node:fs";
import { join } from "node:path";
import { readCsv } from "../lib/csv";
import { splitMulti } from "../lib/normalize";
import { ESCO, ONET, STACKOVERFLOW, SURVEY, WIKIDATA } from "../sources/catalog";
import { readTagsFile } from "../sources/stackoverflow";
import type { StackOverflowTag } from "./stackoverflow";

export interface EscoSkill {
  uri: string;
  label: string;
  kind: "skill" | "knowledge";
  reuseLevel: string;
  description: string;
  altLabels: string[];
  hiddenLabels: string[];
}

export interface EscoData {
  skills: EscoSkill[];
  digitalUris: Set<string>;
  occupationsByLabel: Map<string, string>;
  occupationAltLabels: Map<string, string[]>;
  occupationSkills: Map<string, { skillUri: string; relation: "essential" | "optional" }[]>;
  occupationBroader: { narrower: string; broader: string }[];
  skillBroader: { narrower: string; broader: string }[];
}

export async function loadEsco(raw: string): Promise<EscoData> {
  const dir = ESCO.dir(raw);

  const skills: EscoSkill[] = [];
  for await (const r of readCsv(join(dir, ESCO.files.skills))) {
    if (r.status && r.status !== "released") continue;
    if (!r.conceptUri || !r.preferredLabel) continue;
    skills.push({
      uri: r.conceptUri,
      label: r.preferredLabel.trim(),
      kind: r.skillType === "knowledge" ? "knowledge" : "skill",
      reuseLevel: r.reuseLevel ?? "",
      description: (r.description || r.definition || "").trim(),
      altLabels: splitMulti(r.altLabels),
      hiddenLabels: splitMulti(r.hiddenLabels),
    });
  }

  const digitalUris = new Set<string>();
  for await (const r of readCsv(join(dir, ESCO.files.digital))) {
    if (r.conceptUri) digitalUris.add(r.conceptUri);
  }

  const occupationsByLabel = new Map<string, string>();
  const occupationAltLabels = new Map<string, string[]>();
  for await (const r of readCsv(join(dir, ESCO.files.occupations))) {
    if (r.conceptUri && r.preferredLabel)
      occupationsByLabel.set(r.preferredLabel.trim(), r.conceptUri);
    if (r.conceptUri) occupationAltLabels.set(r.conceptUri, splitMulti(r.altLabels));
  }

  const occupationSkills = new Map<
    string,
    { skillUri: string; relation: "essential" | "optional" }[]
  >();
  for await (const r of readCsv(join(dir, ESCO.files.occupationSkills))) {
    if (!r.occupationUri || !r.skillUri) continue;
    const list = occupationSkills.get(r.occupationUri) ?? [];
    list.push({
      skillUri: r.skillUri,
      relation: r.relationType === "essential" ? "essential" : "optional",
    });
    occupationSkills.set(r.occupationUri, list);
  }

  const occupationBroader: { narrower: string; broader: string }[] = [];
  for await (const r of readCsv(join(dir, ESCO.files.occupationBroader))) {
    if (
      r.conceptType === "Occupation" &&
      r.broaderType === "Occupation" &&
      r.conceptUri &&
      r.broaderUri
    ) {
      occupationBroader.push({ narrower: r.conceptUri, broader: r.broaderUri });
    }
  }

  const skillBroader: { narrower: string; broader: string }[] = [];
  const skillBroaderPath = join(dir, ESCO.files.skillBroader);
  if (existsSync(skillBroaderPath)) {
    for await (const r of readCsv(skillBroaderPath)) {
      if (
        r.conceptType === "KnowledgeSkillCompetence" &&
        r.broaderType === "KnowledgeSkillCompetence" &&
        r.conceptUri &&
        r.broaderUri
      ) {
        skillBroader.push({ narrower: r.conceptUri, broader: r.broaderUri });
      }
    }
  }

  return {
    skills,
    digitalUris,
    occupationsByLabel,
    occupationAltLabels,
    occupationSkills,
    occupationBroader,
    skillBroader,
  };
}

export interface OnetSoftware {
  name: string;
  category: string;
  hot: boolean;
}

export interface OnetData {
  titles: Map<string, string>;
  software: Map<string, OnetSoftware[]>;
  related: { from: string; to: string; tier: string }[];
}

const tsv = { delimiter: "\t", quoted: false } as const;

export async function loadOnet(raw: string): Promise<OnetData> {
  const dir = ONET.dir(raw);

  const titles = new Map<string, string>();
  for await (const r of readCsv(join(dir, ONET.files.occupations), tsv)) {
    const code = r["O*NET-SOC Code"];
    if (code && r.Title) titles.set(code, r.Title);
  }

  const software = new Map<string, OnetSoftware[]>();
  for await (const r of readCsv(join(dir, ONET.files.software), tsv)) {
    const code = r["O*NET-SOC Code"];
    const name = r["Workplace Example"];
    if (!code || !name) continue;
    const list = software.get(code) ?? [];
    list.push({
      name: name.trim(),
      category: r["Element Name"] ?? "",
      hot: r["Hot Technology"] === "Y",
    });
    software.set(code, list);
  }

  const related: { from: string; to: string; tier: string }[] = [];
  for await (const r of readCsv(join(dir, ONET.files.related), tsv)) {
    const from = r["O*NET-SOC Code"];
    const to = r["Related O*NET-SOC Code"];
    if (from && to) related.push({ from, to, tier: r["Relatedness Tier"] ?? "" });
  }

  return { titles, software, related };
}

export interface WikidataItem {
  id: string;
  label: string;
  aliases: string[];
  stackoverflowTag: string | null;
  typed: boolean;
}

export async function loadWikidata(raw: string): Promise<WikidataItem[]> {
  const typedPath = WIKIDATA.typedPath(raw);
  let typed: Set<string> | undefined;
  if (existsSync(typedPath)) {
    typed = new Set();
    for await (const r of readCsv(typedPath)) {
      const id = r.item?.split("/").pop();
      if (id) typed.add(id);
    }
  }
  const items: WikidataItem[] = [];
  for await (const r of readCsv(WIKIDATA.path(raw))) {
    const id = r.item?.split("/").pop();
    if (!id || !/^Q\d+$/.test(id) || !r.label) continue;
    const tag = r.soTag?.replace("https://stackoverflow.com/tags/", "") || null;
    items.push({
      id,
      label: r.label.trim(),
      aliases: splitMulti(r.alts),
      stackoverflowTag: tag ? decodeURIComponent(tag) : null,
      typed: typed ? typed.has(id) : true,
    });
  }
  return items.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

export interface SurveyRoleUsage {
  respondents: number;
  counts: Map<string, number>;
}

export interface SurveyData {
  roles: Map<string, SurveyRoleUsage>;
  totalRespondents: number;
}

export async function loadSurvey(raw: string): Promise<SurveyData> {
  const roles = new Map<string, SurveyRoleUsage>();
  let totalRespondents = 0;

  for await (const r of readCsv(SURVEY.path(raw))) {
    const techs = new Set<string>();
    for (const column of SURVEY.techColumns) {
      for (const tech of splitMulti(r[column], ";")) techs.add(tech);
    }
    if (techs.size === 0) continue;
    totalRespondents++;

    for (const role of splitMulti(r.Role, ";")) {
      const usage = roles.get(role) ?? { respondents: 0, counts: new Map<string, number>() };
      usage.respondents++;
      for (const tech of techs) usage.counts.set(tech, (usage.counts.get(tech) ?? 0) + 1);
      roles.set(role, usage);
    }
  }

  return { roles, totalRespondents };
}

export async function loadStackOverflow(raw: string): Promise<StackOverflowTag[]> {
  const file = await readTagsFile(STACKOVERFLOW.path(raw));
  if (!file) return [];
  return file.tags.map((t) => ({
    name: t.name,
    count: t.count,
    excerpt: file.wikis[t.name] ?? null,
  }));
}

export interface SourceData {
  esco: EscoData;
  onet: OnetData;
  wikidata: WikidataItem[];
  survey: SurveyData;
  stackoverflow: StackOverflowTag[];
}

export async function loadSources(raw: string): Promise<SourceData> {
  const [esco, onet, wikidata, survey, stackoverflow] = await Promise.all([
    loadEsco(raw),
    loadOnet(raw),
    loadWikidata(raw),
    loadSurvey(raw),
    loadStackOverflow(raw),
  ]);
  return { esco, onet, wikidata, survey, stackoverflow };
}
