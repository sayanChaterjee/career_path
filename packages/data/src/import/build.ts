import { baseLabel, nameVariants, normalizeAlias } from "../lib/normalize";
import { ESSENTIAL_THRESHOLD, noisyOr } from "../lib/scoring";
import type { RoleFamily, Seeds } from "../seed/types";
import type { SourceData } from "./loaders";
import { deriveTagSkill, isVersionTag } from "./stackoverflow";

export type SkillKind = "skill" | "knowledge" | "technology";
export type AliasSource =
  | "label"
  | "esco_alt"
  | "esco_hidden"
  | "wikidata"
  | "stackoverflow"
  | "onet"
  | "survey"
  | "manual";

export interface SkillRecord {
  sourceKey: string;
  label: string;
  kind: SkillKind;
  description: string | null;
  escoUri: string | null;
  wikidataId: string | null;
  stackoverflowTag: string | null;
  reuseLevel: string | null;
  isDigital: boolean;
  substitutionGroup: string | null;
}

export interface AliasRecord {
  sourceKey: string;
  alias: string;
  aliasNormalized: string;
  source: AliasSource;
  confidence: number;
}

export interface RoleRecord {
  slug: string;
  title: string;
  family: RoleFamily;
  description: string;
  isEntryLevel: boolean;
  level: number;
  escoOccupationUris: string[];
  onetSocCodes: string[];
  surveyRoles: string[];
  titles: { title: string; titleNormalized: string; source: "seed" | "esco" }[];
}

export interface RoleSkillRecord {
  roleSlug: string;
  skillKey: string;
  relation: "essential" | "optional";
  importance: number;
  sources: string[];
  evidence: Record<string, number>;
}

export interface TransitionRecord {
  from: string;
  to: string;
  strength: number;
  sources: string[];
}

export interface SkillBroaderRecord {
  skillKey: string;
  broaderKey: string;
}

export interface BuiltTaxonomy {
  skills: SkillRecord[];
  skillBroader: SkillBroaderRecord[];
  aliases: AliasRecord[];
  roles: RoleRecord[];
  roleSkills: RoleSkillRecord[];
  transitions: TransitionRecord[];
  merges: { from: string; into: string }[];
  stats: Record<string, number>;
}

export interface BuildOptions {
  surveyMinRespondents: number;
  surveyMinShare: number;
}

export const defaultBuildOptions: BuildOptions = { surveyMinRespondents: 50, surveyMinShare: 0.08 };

const SOURCE_PRIORITY: Record<AliasSource, number> = {
  label: 7,
  manual: 6,
  wikidata: 5,
  stackoverflow: 4.5,
  esco_alt: 4,
  onet: 3,
  survey: 2,
  esco_hidden: 1,
};

const SURVEY_EXCLUDED_TOOLS = new Set([
  "npm",
  "pip",
  "Homebrew",
  "uv",
  "pnpm",
  "NuGet",
  "Yarn",
  "APT",
  "Cargo",
  "Winget",
  "Chocolatey",
  "Composer",
  "Pacman",
  "Poetry",
  "Conda",
  "Nix",
]);

const ONET_EXCLUDED_CATEGORIES = new Set([
  "Office suite software",
  "Spreadsheet software",
  "Presentation software",
  "Word processing software",
  "Electronic mail software",
  "Video conferencing software",
  "Desktop communications software",
  "Desktop publishing software",
  "Document management software",
  "Medical software",
  "Financial analysis software",
  "Accounting software",
  "Human resources software",
  "Sales and marketing software",
  "Customer relationship management CRM software",
  "Enterprise resource planning ERP software",
  "Video creation and editing software",
  "Computer aided design CAD software",
  "Geographic information system",
  "Graphics or photo imaging software",
  "Web page creation and editing software",
  "Project management software",
  "Calendar and scheduling software",
  "Instant messaging software",
]);

const ONET_FAMILY_ALLOWED: Partial<Record<RoleFamily, Set<string>>> = {
  design_product: new Set([
    "Graphics or photo imaging software",
    "Web page creation and editing software",
    "Project management software",
  ]),
  management: new Set(["Project management software"]),
};

const ONET_HOT_WEIGHT = 0.3;
const MANUAL_SKILL_WEIGHT = 0.7;
const MIN_IMPORTANCE = 0.15;
const ESCO_WEIGHT = {
  digital: { essential: 0.55, optional: 0.2 },
  other: { essential: 0.4, optional: 0.1 },
} as const;
const ESCO_NO_SURVEY_BOOST = 0.1;
const MAX_DERIVED_TRANSITIONS_PER_ROLE = 6;

const TIER_WEIGHT: Record<string, number> = {
  "Primary-Short": 0.5,
  "Primary-Long": 0.35,
  Supplemental: 0.2,
};
const SHARED_OCCUPATION_WEIGHT = 0.25;
const ONET_ONLY_MIN_OVERLAP = 0.2;
const ONET_ONLY_MIN_OVERLAP_SAME_FAMILY = 0.1;
const ONET_ONLY_WEAK_FACTOR = 0.25;
const PLAIN_WORD_MIN = 3;
const ESCO_BROADER_WEIGHT = 0.25;

interface Candidate {
  key: string;
  confidence: number;
  priority: number;
}

const MERGED_LABEL_SOURCE: Record<string, [AliasSource, number]> = {
  wd: ["wikidata", 0.95],
  so: ["stackoverflow", 0.9],
  onet: ["onet", 0.85],
  survey: ["survey", 0.85],
};

class SkillIndex {
  readonly skills = new Map<string, SkillRecord>();
  private readonly aliases = new Map<string, Map<string, AliasRecord>>();
  private readonly byAlias = new Map<string, Candidate[]>();
  private readonly redirects = new Map<string, { into: string; label: string }>();
  readonly merged = new Map<string, string>();
  readonly mergeLabelChanged: string[] = [];

  redirect(from: string, into: string, label: string) {
    this.redirects.set(from, { into, label });
  }

  canonical(key: string): string {
    return this.merged.get(key) ?? key;
  }

  addSkill(record: SkillRecord) {
    const redirect = this.redirects.get(record.sourceKey);
    if (redirect && !this.merged.has(record.sourceKey)) {
      if (redirect.label === record.label) this.merged.set(record.sourceKey, redirect.into);
      else this.mergeLabelChanged.push(record.sourceKey);
    }
    const into = this.merged.get(record.sourceKey);
    if (into) {
      const target = this.skills.get(into)!;
      target.wikidataId ??= record.wikidataId;
      target.stackoverflowTag ??= record.stackoverflowTag;
      const [source, confidence] = MERGED_LABEL_SOURCE[record.sourceKey.split(":")[0]!] ?? [
        "manual",
        0.9,
      ];
      this.addAlias(into, record.label, source, confidence);
      return target;
    }
    const existing = this.skills.get(record.sourceKey);
    if (existing) return existing;
    this.skills.set(record.sourceKey, record);
    this.addAlias(record.sourceKey, record.label, "label", 1);
    return record;
  }

  addAlias(rawKey: string, alias: string, source: AliasSource, confidence: number) {
    const key = this.canonical(rawKey);
    const normalized = normalizeAlias(alias);
    if (normalized.length === 0 || normalized.length > 200) return;
    const perSkill = this.aliases.get(key) ?? new Map<string, AliasRecord>();
    const prev = perSkill.get(normalized);
    if (
      prev &&
      (prev.confidence > confidence || SOURCE_PRIORITY[prev.source] >= SOURCE_PRIORITY[source])
    ) {
      return;
    }
    perSkill.set(normalized, {
      sourceKey: key,
      alias,
      aliasNormalized: normalized,
      source,
      confidence,
    });
    this.aliases.set(key, perSkill);

    const list = (this.byAlias.get(normalized) ?? []).filter((c) => c.key !== key);
    list.push({ key, confidence, priority: SOURCE_PRIORITY[source] });
    this.byAlias.set(normalized, list);
  }

  resolve(name: string): string | undefined {
    for (const variant of nameVariants(name)) {
      const best = this.best(variant);
      if (best) return best;
    }
    return undefined;
  }

  best(normalized: string): string | undefined {
    const list = this.byAlias.get(normalized);
    if (!list || list.length === 0) return undefined;
    return [...list].sort(
      (a, b) =>
        b.confidence - a.confidence || b.priority - a.priority || a.key.localeCompare(b.key),
    )[0]?.key;
  }

  strong(normalized: string, minPriority = 2): string | undefined {
    const list = (this.byAlias.get(normalized) ?? []).filter(
      (c) => c.confidence >= 0.8 && c.priority >= minPriority,
    );
    if (list.length === 0) return undefined;
    return [...list].sort(
      (a, b) =>
        b.confidence - a.confidence || b.priority - a.priority || a.key.localeCompare(b.key),
    )[0]?.key;
  }

  allAliases(): AliasRecord[] {
    return [...this.aliases.values()].flatMap((m) => [...m.values()]);
  }
}

function technologyFrom(sourceKey: string, label: string): SkillRecord {
  return {
    sourceKey,
    label,
    kind: "technology",
    description: null,
    escoUri: null,
    wikidataId: null,
    stackoverflowTag: null,
    reuseLevel: null,
    isDigital: true,
    substitutionGroup: null,
  };
}

export function buildTaxonomy(
  sources: SourceData,
  seeds: Seeds,
  options: BuildOptions = defaultBuildOptions,
): BuiltTaxonomy {
  const index = new SkillIndex();
  const stats: Record<string, number> = {};
  const bump = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);

  const escoDigitalByBase = new Map<string, string>();
  for (const s of sources.esco.skills) {
    const key = `esco:${s.uri}`;
    const isDigital = sources.esco.digitalUris.has(s.uri);
    index.addSkill({
      sourceKey: key,
      label: s.label,
      kind: s.kind,
      description: s.description || null,
      escoUri: s.uri,
      wikidataId: null,
      stackoverflowTag: null,
      reuseLevel: s.reuseLevel || null,
      isDigital,
      substitutionGroup: null,
    });
    for (const alt of s.altLabels) index.addAlias(key, alt, "esco_alt", 0.8);
    for (const hidden of s.hiddenLabels) index.addAlias(key, hidden, "esco_hidden", 0.6);
    if (isDigital) {
      const base = baseLabel(s.label);
      if (!escoDigitalByBase.has(base)) escoDigitalByBase.set(base, key);
    }
    bump("esco_skills");
  }

  const escoByLabel = new Map<string, string[]>();
  for (const s of sources.esco.skills)
    escoByLabel.set(s.label, [...(escoByLabel.get(s.label) ?? []), `esco:${s.uri}`]);
  for (const merge of seeds.merges ?? []) {
    const targets = escoByLabel.get(merge.into) ?? [];
    if (targets.length !== 1)
      throw new Error(`merge ${merge.from}: ESCO skill "${merge.into}" matches ${targets.length}`);
    index.redirect(merge.from, targets[0]!, merge.label);
  }

  const plain = plainWords(sources.esco.skills.map((sk) => sk.description));
  const wikidataByBase = new Map<string, string>();
  for (const item of sources.wikidata) {
    if (!item.typed && plain.has(item.label)) {
      bump("wikidata_plain_words_skipped");
      continue;
    }
    const base = baseLabel(item.label);
    const escoKey = escoDigitalByBase.get(base);
    let key: string;
    if (escoKey) {
      const skill = index.skills.get(escoKey)!;
      if (!skill.wikidataId) {
        skill.wikidataId = item.id;
        skill.stackoverflowTag = item.stackoverflowTag;
        bump("wikidata_merged_into_esco");
      }
      key = escoKey;
    } else if (wikidataByBase.has(base)) {
      key = wikidataByBase.get(base)!;
      bump("wikidata_duplicate_labels");
    } else {
      key = `wd:${item.id}`;
      index.addSkill({
        ...technologyFrom(key, item.label),
        wikidataId: item.id,
        stackoverflowTag: item.stackoverflowTag,
      });
      bump("wikidata_technologies");
    }
    wikidataByBase.set(base, key);
    index.addAlias(key, item.label, "wikidata", 0.95);
    for (const alias of item.aliases) index.addAlias(key, alias, "wikidata", 0.9);
    if (item.stackoverflowTag)
      index.addAlias(key, item.stackoverflowTag.replace(/-/g, " "), "wikidata", 0.85);
  }

  const deferredAliases: typeof seeds.aliases = [];
  for (const seed of seeds.aliases) {
    const key = index.resolve(seed.skill);
    if (key) index.addAlias(key, seed.alias, "manual", 1);
    else deferredAliases.push(seed);
  }

  const wikidataTags = new Set(
    sources.wikidata.map((w) => w.stackoverflowTag).filter((t) => t !== null),
  );
  const tagNames = new Set(sources.stackoverflow.map((t) => t.name));
  for (const tag of sources.stackoverflow) {
    if (wikidataTags.has(tag.name)) continue;
    if (isVersionTag(tag.name) && tagNames.has(tag.name.replace(/-?(\d+(\.\d+)*|\d+\.x)$/, "")))
      continue;
    const derived = deriveTagSkill(tag);
    if (!derived) {
      bump(tag.excerpt === null ? "so_without_excerpt" : "so_skipped");
      continue;
    }
    const existing = [derived.label, tag.name.replace(/-/g, " ")]
      .map((n) => index.strong(normalizeAlias(n), SOURCE_PRIORITY.stackoverflow))
      .find((k) => {
        const s = k ? index.skills.get(k) : undefined;
        return s !== undefined && (s.kind === "technology" || s.isDigital);
      });
    if (existing && derived.viaPrefix) {
      bump("so_skipped");
      continue;
    }
    let key: string;
    if (existing) {
      key = existing;
      const skill = index.skills.get(key)!;
      if (!skill.stackoverflowTag) skill.stackoverflowTag = tag.name;
      index.addAlias(key, derived.label, "stackoverflow", 0.9);
      bump("so_merged");
    } else {
      key = `so:${tag.name}`;
      index.addSkill({ ...technologyFrom(key, derived.label), stackoverflowTag: tag.name });
      bump("so_created");
    }
    for (const alias of derived.aliases) index.addAlias(key, alias, "stackoverflow", 0.85);
  }

  const resolveOrCreate = (name: string, source: "onet" | "survey") => {
    const found = index.resolve(name);
    if (found) {
      index.addAlias(found, name, source, 0.85);
      bump(`${source}_resolved`);
      return found;
    }
    const label = name.replace(/\s+software$/i, "").trim();
    const key = `${source}:${normalizeAlias(label)}`;
    if (!index.skills.has(index.canonical(key))) {
      const added = index.addSkill(technologyFrom(key, label));
      for (const variant of nameVariants(name).slice(1)) index.addAlias(key, variant, source, 0.75);
      if (added.sourceKey === key) bump(`${source}_created`);
    }
    index.addAlias(key, name, source, 0.85);
    return index.canonical(key);
  };

  const surveyRoleNames = new Set(sources.survey.roles.keys());
  const roles: RoleRecord[] = [];
  const roleSkills: RoleSkillRecord[] = [];

  for (const seed of seeds.roles) {
    const escoUris = seed.esco.map((label) => {
      const uri = sources.esco.occupationsByLabel.get(label);
      if (!uri) throw new Error(`role ${seed.slug}: ESCO occupation "${label}" not found`);
      return uri;
    });
    for (const code of seed.onet) {
      if (!sources.onet.titles.has(code))
        throw new Error(`role ${seed.slug}: O*NET code ${code} not found`);
    }
    for (const name of seed.survey) {
      if (!surveyRoleNames.has(name))
        throw new Error(`role ${seed.slug}: survey role "${name}" not found`);
    }

    roles.push({
      slug: seed.slug,
      title: seed.title,
      family: seed.family,
      description: seed.description,
      isEntryLevel: seed.entry ?? false,
      level: seed.entry ? 1 : (seed.level ?? 2),
      escoOccupationUris: escoUris,
      onetSocCodes: seed.onet,
      surveyRoles: seed.survey,
      titles: [],
    });

    const evidence = new Map<string, Record<string, number>>();
    const put = (key: string, source: string, weight: number) => {
      const e = evidence.get(key) ?? {};
      e[source] = Math.max(e[source] ?? 0, Math.round(weight * 1000) / 1000);
      evidence.set(key, e);
    };

    const surveyUsage = { respondents: 0, counts: new Map<string, number>() };
    for (const name of seed.survey) {
      const usage = sources.survey.roles.get(name)!;
      surveyUsage.respondents += usage.respondents;
      for (const [tech, n] of usage.counts)
        surveyUsage.counts.set(tech, (surveyUsage.counts.get(tech) ?? 0) + n);
    }
    const hasSurvey = surveyUsage.respondents >= options.surveyMinRespondents;

    const boost = hasSurvey ? 0 : ESCO_NO_SURVEY_BOOST;
    for (const uri of escoUris) {
      for (const rel of sources.esco.occupationSkills.get(uri) ?? []) {
        const key = `esco:${rel.skillUri}`;
        const skill = index.skills.get(key);
        if (!skill) continue;
        const weights = skill.isDigital ? ESCO_WEIGHT.digital : ESCO_WEIGHT.other;
        put(key, "esco", weights[rel.relation] + boost);
      }
    }

    const allowed = ONET_FAMILY_ALLOWED[seed.family];
    for (const code of seed.onet) {
      for (const sw of sources.onet.software.get(code) ?? []) {
        if (!sw.hot) continue;
        if (ONET_EXCLUDED_CATEGORIES.has(sw.category) && !allowed?.has(sw.category)) continue;
        put(resolveOrCreate(sw.name, "onet"), "onet", ONET_HOT_WEIGHT);
      }
    }

    if (hasSurvey) {
      for (const [tech, n] of surveyUsage.counts) {
        const share = n / surveyUsage.respondents;
        if (share < options.surveyMinShare || SURVEY_EXCLUDED_TOOLS.has(tech)) continue;
        put(resolveOrCreate(tech, "survey"), "survey", share);
      }
    } else if (seed.survey.length > 0) {
      bump("roles_survey_below_threshold");
    }

    for (const name of seed.extraSkills ?? []) {
      const key = index.resolve(name);
      if (!key) throw new Error(`role ${seed.slug}: extra skill "${name}" not found`);
      put(key, "manual", MANUAL_SKILL_WEIGHT);
    }

    for (const name of seed.excludeSkills ?? []) {
      const key = index.resolve(name);
      if (!key) throw new Error(`role ${seed.slug}: excluded skill "${name}" not found`);
      evidence.delete(key);
    }

    for (const slug of seed.excludeGroups ?? []) {
      const group = seeds.groups?.find((g) => g.slug === slug);
      if (!group) throw new Error(`role ${seed.slug}: excluded group "${slug}" not found`);
      for (const name of group.skills) {
        const key = index.resolve(name);
        if (key) evidence.delete(key);
      }
    }

    for (const [key, e] of evidence) {
      const importance = noisyOr(Object.values(e));
      if (importance < MIN_IMPORTANCE) continue;
      roleSkills.push({
        roleSlug: seed.slug,
        skillKey: key,
        relation: importance >= ESSENTIAL_THRESHOLD ? "essential" : "optional",
        importance,
        sources: Object.keys(e).sort(),
        evidence: e,
      });
    }
  }

  for (const seed of deferredAliases) {
    const key = index.resolve(seed.skill);
    if (!key) throw new Error(`alias seed: skill "${seed.skill}" not found`);
    index.addAlias(key, seed.alias, "manual", 1);
  }

  for (const group of seeds.groups ?? []) {
    for (const name of group.skills) {
      const key = index.resolve(name);
      if (!key) throw new Error(`substitution group ${group.slug}: skill "${name}" not found`);
      const skill = index.skills.get(key)!;
      if (skill.substitutionGroup && skill.substitutionGroup !== group.slug) {
        throw new Error(
          `substitution group ${group.slug}: "${name}" is already in ${skill.substitutionGroup}`,
        );
      }
      skill.substitutionGroup = group.slug;
      bump("grouped_skills");
    }
  }

  const skillBroader: SkillBroaderRecord[] = [];
  for (const group of seeds.groups ?? []) {
    for (const implied of group.implies ?? []) {
      const broaderKey = index.resolve(implied);
      if (!broaderKey) {
        throw new Error(`substitution group ${group.slug}: implied skill "${implied}" not found`);
      }
      for (const name of group.skills) {
        const skillKey = index.resolve(name)!;
        if (skillKey !== broaderKey) skillBroader.push({ skillKey, broaderKey });
      }
    }
  }
  stats.implied_links = skillBroader.length;
  for (const rel of sources.esco.skillBroader) {
    const skillKey = `esco:${rel.narrower}`;
    const broaderKey = `esco:${rel.broader}`;
    if (skillKey === broaderKey || !index.skills.has(skillKey) || !index.skills.has(broaderKey))
      continue;
    skillBroader.push({ skillKey, broaderKey });
  }
  const uniqueLinks = new Map(skillBroader.map((b) => [`${b.skillKey}>${b.broaderKey}`, b]));
  skillBroader.length = 0;
  skillBroader.push(...uniqueLinks.values());
  stats.skill_broader = skillBroader.length;

  assignRoleTitles(roles, seeds, sources, stats);

  const essentials = new Map<string, Set<string>>();
  for (const rs of roleSkills) {
    if (rs.relation !== "essential") continue;
    const skill = index.skills.get(rs.skillKey);
    const concrete = Boolean(skill?.wikidataId || skill?.stackoverflowTag);
    const practice =
      rs.sources.length === 1 &&
      rs.sources[0] === "esco" &&
      (skill?.kind === "skill" || (skill?.kind === "knowledge" && !concrete));
    if (practice) continue;
    essentials.set(rs.roleSlug, (essentials.get(rs.roleSlug) ?? new Set()).add(rs.skillKey));
  }
  const transitions = buildTransitions(sources, seeds, roles, essentials, stats);

  stats.skills = index.skills.size;
  stats.roles = roles.length;
  stats.role_skills = roleSkills.length;
  stats.role_skills_essential = roleSkills.filter((r) => r.relation === "essential").length;
  stats.transitions = transitions.length;
  const aliases = index.allAliases();
  stats.aliases = aliases.length;
  const merges = [...index.merged].map(([from, into]) => ({ from, into }));
  stats.merges_applied = merges.length;
  stats.merges_unused = (seeds.merges?.length ?? 0) - merges.length;
  stats.merges_label_changed = index.mergeLabelChanged.length;

  return {
    skills: [...index.skills.values()],
    skillBroader,
    aliases,
    roles,
    roleSkills,
    transitions,
    merges,
    stats,
  };
}

function assignRoleTitles(
  roles: RoleRecord[],
  seeds: Seeds,
  sources: SourceData,
  stats: Record<string, number>,
) {
  const rolesByOccupation = new Map<string, string[]>();
  for (const r of roles) {
    for (const uri of r.escoOccupationUris) {
      rolesByOccupation.set(uri, [...(rolesByOccupation.get(uri) ?? []), r.slug]);
    }
  }
  const occupationLabel = new Map(
    [...sources.esco.occupationsByLabel].map(([label, uri]) => [uri, label]),
  );
  const candidates = new Map<string, { slug: string; title: string; source: "seed" | "esco" }[]>();
  const add = (slug: string, title: string, source: "seed" | "esco") => {
    const normalized = normalizeAlias(title);
    if (!normalized) return;
    const list = candidates.get(normalized) ?? [];
    if (!list.some((c) => c.slug === slug)) list.push({ slug, title, source });
    candidates.set(normalized, list);
  };
  for (const r of roles) {
    add(r.slug, r.title, "seed");
    for (const t of seeds.titles?.[r.slug] ?? []) add(r.slug, t, "seed");
    for (const uri of r.escoOccupationUris) {
      if (rolesByOccupation.get(uri)!.length !== 1) continue;
      add(r.slug, occupationLabel.get(uri) ?? "", "esco");
      for (const alt of sources.esco.occupationAltLabels.get(uri) ?? []) add(r.slug, alt, "esco");
    }
  }
  const bySlug = new Map(roles.map((r) => [r.slug, r]));
  for (const [normalized, list] of candidates) {
    const seeded = list.filter((c) => c.source === "seed");
    const owners = seeded.length > 0 ? seeded : list;
    if (owners.length > 1) {
      stats.role_titles_ambiguous = (stats.role_titles_ambiguous ?? 0) + 1;
      continue;
    }
    const c = owners[0]!;
    bySlug
      .get(c.slug)!
      .titles.push({ title: c.title, titleNormalized: normalized, source: c.source });
  }
  stats.role_titles = roles.reduce((n, r) => n + r.titles.length, 0);
}

export function plainWords(descriptions: string[], min = PLAIN_WORD_MIN): Set<string> {
  const counts = new Map<string, number>();
  for (const d of descriptions) {
    for (const w of d.split(/[^A-Za-z]+/)) {
      if (/^[a-z]{3,}$/.test(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }
  return new Set([...counts].filter(([, n]) => n >= min).map(([w]) => w));
}

export function skillOverlap(a: Set<string> | undefined, b: Set<string> | undefined): number {
  if (!a || !b || a.size + b.size === 0) return 0;
  let shared = 0;
  for (const k of a) if (b.has(k)) shared++;
  return shared / (a.size + b.size - shared);
}

function buildTransitions(
  sources: SourceData,
  seeds: Seeds,
  roles: RoleRecord[],
  essentials: Map<string, Set<string>>,
  stats: Record<string, number>,
): TransitionRecord[] {
  const bySlug = new Map(roles.map((r) => [r.slug, r]));
  const edges = new Map<string, { from: string; to: string; weights: Record<string, number> }>();
  const put = (from: string, to: string, source: string, weight: number) => {
    if (from === to) return;
    const id = `${from}>${to}`;
    const e = edges.get(id) ?? { from, to, weights: {} };
    e.weights[source] = Math.max(e.weights[source] ?? 0, weight);
    edges.set(id, e);
  };
  const allowed = (from: string, to: string) => {
    const a = bySlug.get(from);
    const b = bySlug.get(to);
    if (!a || !b || b.isEntryLevel) return false;
    return b.level === a.level || b.level === a.level + 1;
  };

  const rolesBySoc = new Map<string, string[]>();
  for (const r of roles) {
    for (const code of r.onetSocCodes)
      rolesBySoc.set(code, [...(rolesBySoc.get(code) ?? []), r.slug]);
  }

  for (const rel of sources.onet.related) {
    const weight = TIER_WEIGHT[rel.tier];
    if (!weight) continue;
    for (const from of rolesBySoc.get(rel.from) ?? []) {
      for (const to of rolesBySoc.get(rel.to) ?? []) {
        if (allowed(from, to)) put(from, to, "onet_related", weight);
      }
    }
  }

  for (const slugs of rolesBySoc.values()) {
    for (const from of slugs) {
      for (const to of slugs) {
        if (allowed(from, to)) put(from, to, "shared_occupation", SHARED_OCCUPATION_WEIGHT);
      }
    }
  }

  const rolesByEsco = new Map<string, string[]>();
  for (const r of roles) {
    for (const uri of r.escoOccupationUris)
      rolesByEsco.set(uri, [...(rolesByEsco.get(uri) ?? []), r.slug]);
  }
  for (const { narrower, broader } of sources.esco.occupationBroader) {
    for (const a of rolesByEsco.get(narrower) ?? []) {
      for (const b of rolesByEsco.get(broader) ?? []) {
        if (allowed(a, b)) put(a, b, "esco_broader", ESCO_BROADER_WEIGHT);
        if (allowed(b, a)) put(b, a, "esco_broader", ESCO_BROADER_WEIGHT);
      }
    }
  }

  for (const t of seeds.transitions) {
    if (!bySlug.has(t.from)) throw new Error(`transition seed: unknown role ${t.from}`);
    if (!bySlug.has(t.to)) throw new Error(`transition seed: unknown role ${t.to}`);
    put(t.from, t.to, "manual", t.strength);
  }

  let weak = 0;
  const scored = [...edges.values()].map((e) => {
    const sourceList = Object.keys(e.weights).sort();
    let strength = noisyOr(Object.values(e.weights));
    if (sourceList.length === 1 && sourceList[0] === "onet_related") {
      const overlap = skillOverlap(essentials.get(e.from), essentials.get(e.to));
      const sameFamily = bySlug.get(e.from)!.family === bySlug.get(e.to)!.family;
      const related =
        overlap >= ONET_ONLY_MIN_OVERLAP ||
        (sameFamily && overlap >= ONET_ONLY_MIN_OVERLAP_SAME_FAMILY);
      if (!related) {
        strength *= ONET_ONLY_WEAK_FACTOR;
        weak++;
      }
    }
    return { from: e.from, to: e.to, strength, sources: sourceList };
  });
  stats.transitions_onet_only_weak = weak;

  const kept: TransitionRecord[] = [];
  const byFrom = new Map<string, TransitionRecord[]>();
  for (const e of scored) byFrom.set(e.from, [...(byFrom.get(e.from) ?? []), e]);
  for (const list of byFrom.values()) {
    const manual = list.filter((e) => e.sources.includes("manual"));
    const derived = list
      .filter((e) => !e.sources.includes("manual"))
      .sort((a, b) => b.strength - a.strength || a.to.localeCompare(b.to))
      .slice(0, MAX_DERIVED_TRANSITIONS_PER_ROLE);
    kept.push(...manual, ...derived);
  }
  return kept.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}
