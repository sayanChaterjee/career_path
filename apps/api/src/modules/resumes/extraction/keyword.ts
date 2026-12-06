import { sql } from "drizzle-orm";
import type { Database } from "@careerpath/db";
import { lineAround } from "./text";

export type SkillKind = "skill" | "knowledge" | "technology";

export type DictionaryEntry = {
  skillId: number;
  label: string;
  kind: SkillKind;
  surface: string;
  caseSensitive: boolean;
  proseWord: boolean;
  confidence: number;
};

export type KeywordDictionary = { entries: Map<string, DictionaryEntry>; maxTokens: number };

export type KeywordHit = {
  skillId: number;
  label: string;
  kind: SkillKind;
  mention: string;
  evidence: string;
  start: number;
  confidence: number;
};

const COMMON_WORDS = new Set(
  `a an and are as at be best build business by can case change chef close code core data design dart develop
  do docs drive edge elm event express fabric flow flutter for form forms gin go go-to grunt hack hands has have
  in io is it jest just key lead less lift link live make mean meteor mocha nest net next nexus node not of on one
  or out pandas pig play plan pulse puppet r rails react realm redux rest ruby run rust salt sass scale scala search
  serverless service shell sketch slack snap spark spring sql stack storm strapi swift task team test the time to
  tomcat tower track unity up use vault via view vue web will win with work yarn zoom`.split(/\s+/),
);

const AMBIGUOUS_ALWAYS = new Set([
  "a",
  "i",
  "it",
  "is",
  "on",
  "in",
  "as",
  "at",
  "or",
  "and",
  "the",
  "to",
  "of",
  "be",
  "do",
  "go-to",
]);

export function keyOf(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[\s/\-–,()_:;|]+/g, " ")
    .replace(/^[\s"'.]+|[\s"'.]+$/g, "")
    .trim();
}

export type DictionaryRow = {
  skillId: number;
  label: string;
  kind: SkillKind;
  alias: string;
  source: string;
  confidence: number;
};

const CURATED = new Set(["label", "manual"]);
const GENERIC = new Set([
  "email",
  "internet",
  "software",
  "computer",
  "data",
  "database",
  "cloud",
  "web",
  "testing",
  "design",
]);

const PLAIN_WORD_MIN = 3;

export function buildDictionary(
  rows: DictionaryRow[],
  plainWords: ReadonlySet<string> = new Set(),
): KeywordDictionary {
  const entries = new Map<string, DictionaryEntry>();
  let maxTokens = 1;
  for (const row of rows) {
    const key = keyOf(row.alias);
    if (key.length === 0 || AMBIGUOUS_ALWAYS.has(key)) continue;
    const tokens = key.split(" ");
    if (tokens.length > 6) continue;
    const single = tokens.length === 1;
    const surface = row.alias.trim();
    const hasUpper = /\p{Lu}/u.test(surface);
    const plainLower = single && !hasUpper && /^[\p{Ll}]+$/u.test(key);
    const plainWord = single && plainWords.has(key);
    if (plainLower && (!CURATED.has(row.source) || GENERIC.has(key) || plainWord)) continue;
    const shortCaps = single && /^[\p{Lu}\p{N}]{2,5}$/u.test(surface);
    const risky = single && (key.length <= 2 || COMMON_WORDS.has(key) || plainWord || shortCaps);
    if (risky && !hasUpper) continue;
    const candidate: DictionaryEntry = {
      skillId: row.skillId,
      label: row.label,
      kind: row.kind,
      surface,
      caseSensitive: risky,
      proseWord: risky && /^\p{Lu}\p{Ll}+$/u.test(surface),
      confidence: row.confidence,
    };
    const existing = entries.get(key);
    if (!existing || candidate.confidence > existing.confidence) entries.set(key, candidate);
    maxTokens = Math.max(maxTokens, tokens.length);
  }
  return { entries, maxTokens };
}

export async function loadDictionary(db: Database): Promise<KeywordDictionary> {
  const words = await db.execute<{ w: string }>(sql`
    select w from skills s, regexp_split_to_table(s.description, '[^A-Za-z]+') w
    where s.source_key like 'esco:%' and s.retired_at is null and w ~ '^[a-z]{3,}$'
    group by w having count(*) >= ${PLAIN_WORD_MIN}
  `);
  const { rows } = await db.execute<DictionaryRow>(sql`
    select s.id as "skillId", s.label, s.kind, a.alias, a.source, a.confidence
    from skill_aliases a
    join skills s on s.id = a.skill_id
    where s.retired_at is null
      and (s.kind = 'technology' or s.is_digital)
      and a.confidence >= 0.8
      and a.source <> 'esco_hidden'
      and length(a.alias) between 1 and 60
  `);
  return buildDictionary(rows, new Set(words.rows.map((r) => r.w)));
}

const TOKEN = /\.?[\p{L}\p{N}](?:[\p{L}\p{N}+#.'&]*[\p{L}\p{N}+#])?/gu;

type Token = { text: string; start: number; end: number };

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(TOKEN)) {
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

const BREAK = /[\n.;:!?•|]/;

const PLACEHOLDER = /\[(?:email|phone|link)\]/g;

function startsProse(text: string, token: Token, next: Token | undefined): boolean {
  const before = text.slice(0, token.start);
  const atStart = /(^|[\n.!?•|:;]|^\s*[-*•])\s*[-*•]?\s*$/.test(before);
  if (!atStart || !next) return false;
  const gap = text.slice(token.end, next.start);
  return /^\s+$/.test(gap) && !gap.includes("\n") && /^\p{Ll}/u.test(next.text);
}

export function scanKeywords(input: string, dictionary: KeywordDictionary): KeywordHit[] {
  const text = input.replace(PLACEHOLDER, (m) => " ".repeat(m.length));
  const tokens = tokenize(text);
  const hits = new Map<number, KeywordHit>();
  let i = 0;
  while (i < tokens.length) {
    let matched = 0;
    for (let n = Math.min(dictionary.maxTokens, tokens.length - i); n >= 1; n--) {
      const span = tokens.slice(i, i + n);
      if (n > 1 && span.some((t, k) => k > 0 && BREAK.test(text.slice(span[k - 1]!.end, t.start))))
        continue;
      const surfaceText = text.slice(span[0]!.start, span[n - 1]!.end);
      const entry = dictionary.entries.get(keyOf(surfaceText));
      if (!entry) continue;
      if (entry.caseSensitive && surfaceText !== entry.surface) continue;
      if (entry.proseWord && n === 1 && startsProse(text, span[0]!, tokens[i + 1])) continue;
      const start = span[0]!.start;
      const end = span[n - 1]!.end;
      if (!hits.has(entry.skillId)) {
        hits.set(entry.skillId, {
          skillId: entry.skillId,
          label: entry.label,
          kind: entry.kind,
          mention: surfaceText,
          evidence: lineAround(input, start, end),
          start,
          confidence: entry.confidence,
        });
      }
      matched = n;
      break;
    }
    i += matched > 0 ? matched : 1;
  }
  return [...hits.values()];
}
