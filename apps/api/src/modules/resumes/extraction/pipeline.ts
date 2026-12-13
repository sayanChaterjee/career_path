import type { ResumeStats } from "@careerpath/db";
import { scanKeywords, type KeywordDictionary } from "./keyword";
import type { ModelPool } from "../../llm/pool";
import { extractWithLlm, normalizeSection, type LlmCandidate, type LlmResult } from "./llm";
import type { Matcher, MatchTier } from "./matcher";
import { ExtractionError } from "./parse";
import { cleanText, fold, locateEvidence, mentionsName, MIN_TEXT_CHARS, redactPii } from "./text";

export type Mode = "llm" | "keyword" | "hybrid";

export type ExtractedSkill = {
  skillId: number | null;
  label: string | null;
  kind: "skill" | "knowledge" | "technology" | null;
  mention: string;
  evidence: string;
  evidenceStart: number | null;
  section: string;
  explicit: boolean;
  source: "llm" | "keyword";
  matchTier: MatchTier;
  matchScore: number;
  confidence: number;
};

export type ExtractedExperience = {
  position: number;
  title: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  evidence: string;
};

export type PipelineResult = {
  text: string;
  mode: Mode;
  skills: ExtractedSkill[];
  experiences: ExtractedExperience[];
  stats: ResumeStats;
  llm: {
    provider: string;
    model: string;
    usage: { inputTokens: number; outputTokens: number; costUsd: number };
  } | null;
  llmErrors: string[];
  timings: Record<string, number>;
};

export type PipelineDeps = {
  mode: Mode;
  llm: LlmCandidate[];
  pool?: ModelPool;
  llmTimeoutMs?: number;
  dictionary: () => Promise<KeywordDictionary>;
  matcher: Matcher;
  allowKeywordFallback: boolean;
  onStage?: (stage: "extracting" | "matching") => Promise<void> | void;
};

const SECTION_HEADING =
  /^(summary|profile|about|skills|technical skills|core skills|technologies|experience|work experience|employment|professional experience|projects|education|certifications?)\b/i;

function sectionAt(text: string, offset: number): string {
  const before = text.slice(0, offset).split("\n").reverse();
  for (const line of before) {
    const m = line.trim().match(SECTION_HEADING);
    if (m && line.trim().length < 40) {
      const h = m[1]!.toLowerCase();
      if (h.includes("skill") || h === "technologies") return "skills";
      if (h.includes("experience") || h === "employment") return "experience";
      if (h === "projects") return "projects";
      if (h === "education") return "education";
      if (h.startsWith("certification")) return "certifications";
      return "summary";
    }
  }
  return "other";
}

function timed<T>(timings: Record<string, number>, name: string, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  return fn().finally(() => {
    timings[name] = Math.round(performance.now() - start);
  });
}

export function prepareText(raw: string) {
  const cleaned = cleanText(raw);
  const redacted = redactPii(cleaned.text);
  if (redacted.text.length < MIN_TEXT_CHARS) {
    throw new ExtractionError(
      "no_text",
      "Too little text could be read. If this is a scanned PDF, upload a text-based PDF, a DOCX or paste the text.",
    );
  }
  return { text: redacted.text, truncated: cleaned.truncated, redactions: redacted.redactions };
}

export type PreparedText = ReturnType<typeof prepareText>;

export async function runPipeline(
  prepared: PreparedText,
  deps: PipelineDeps,
): Promise<PipelineResult> {
  const timings: Record<string, number> = {};
  const { text, truncated, redactions } = prepared;
  const folded = fold(text);
  const llmErrors: string[] = [];

  let mode = deps.mode;
  let llmOut: LlmResult | null = null;
  let degraded = false;

  await deps.onStage?.("extracting");
  if (mode !== "keyword") {
    try {
      const pool = deps.pool;
      const models = pool ? await pool.available(deps.llm) : deps.llm;
      if (deps.llm.length > 0 && models.length === 0)
        throw new ExtractionError("llm_unavailable", "Every AI model is out of quota for now");
      const r = await timed(timings, "llm", () =>
        extractWithLlm(models, text, {
          timeoutMs: deps.llmTimeoutMs,
          ...(pool
            ? {
                onError: (m, err) => pool.failed(m, err),
                onSuccess: (m, tokens) => pool.succeeded(m, tokens),
              }
            : {}),
        }),
      );
      llmOut = r;
      llmErrors.push(...r.attempts.map((a) => `${a.provider}/${a.model}: ${a.error}`));
    } catch (err) {
      if (err instanceof ExtractionError && err.retryable && !deps.allowKeywordFallback) throw err;
      llmErrors.push(err instanceof Error ? err.message : String(err));
      mode = "keyword";
      degraded = true;
    }
  }

  const candidates: Omit<
    ExtractedSkill,
    "skillId" | "label" | "kind" | "matchTier" | "matchScore" | "confidence"
  >[] = [];
  let droppedNoEvidence = 0;

  if (llmOut) {
    for (const s of llmOut.extraction.skills) {
      const located = locateEvidence(folded, text, s.evidence);
      if (!located) {
        droppedNoEvidence++;
        continue;
      }
      candidates.push({
        mention: s.name.trim(),
        evidence: located.quote,
        evidenceStart: located.start,
        section: normalizeSection(s.section),
        explicit: mentionsName(located.quote, [s.name]),
        source: "llm",
      });
    }
  }

  await deps.onStage?.("matching");
  const matches = await timed(timings, "match", () =>
    deps.matcher(candidates.map((c) => c.mention)),
  );

  const bySkill = new Map<number, ExtractedSkill>();
  const unmatched = new Map<string, ExtractedSkill>();
  const tierCounts = { alias: 0, trigram: 0, vector: 0 };

  for (const c of candidates) {
    const m = matches.get(c.mention)!;
    const explicit = c.explicit || (m.label !== null && mentionsName(c.evidence, [m.label]));
    const confidence = Math.min(
      1,
      Math.max(0, (explicit ? 1 : 0.7) * (m.tier === "none" ? 0.5 : m.score)),
    );
    const skill: ExtractedSkill = {
      ...c,
      explicit,
      skillId: m.skillId,
      label: m.label,
      kind: m.kind,
      matchTier: m.tier,
      matchScore: m.score,
      confidence: Number(confidence.toFixed(3)),
    };
    if (m.skillId === null) {
      const key = c.mention.toLowerCase();
      if (!unmatched.has(key)) unmatched.set(key, skill);
      continue;
    }
    const prev = bySkill.get(m.skillId);
    if (!prev || skill.confidence > prev.confidence) bySkill.set(m.skillId, skill);
  }

  if (mode !== "llm") {
    const dictionary = await deps.dictionary();
    const hits = await timed(timings, "keyword", async () => scanKeywords(text, dictionary));
    for (const h of hits) {
      if (bySkill.has(h.skillId)) continue;
      bySkill.set(h.skillId, {
        skillId: h.skillId,
        label: h.label,
        kind: h.kind,
        mention: h.mention,
        evidence: h.evidence,
        evidenceStart: h.start,
        section: sectionAt(text, h.start),
        explicit: true,
        source: "keyword",
        matchTier: "alias",
        matchScore: h.confidence,
        confidence: Number((h.confidence * 0.85).toFixed(3)),
      });
    }
  }

  for (const s of bySkill.values()) {
    if (s.matchTier === "alias" || s.matchTier === "trigram" || s.matchTier === "vector")
      tierCounts[s.matchTier]++;
  }

  const experiences: ExtractedExperience[] = (llmOut?.extraction.experiences ?? [])
    .flatMap((e, i) => {
      const located =
        locateEvidence(folded, text, e.evidence) ?? locateEvidence(folded, text, e.title);
      if (!located) return [];
      return [
        {
          position: i,
          title: e.title.trim(),
          organization: e.organization?.trim() || null,
          startDate: e.start,
          endDate: e.current ? null : e.end,
          isCurrent: e.current,
          evidence: located.quote,
        },
      ];
    })
    .map((e, i) => ({ ...e, position: i }));

  return {
    text,
    mode,
    skills: [...bySkill.values(), ...unmatched.values()],
    experiences,
    stats: {
      mentions: llmOut?.extraction.skills.length ?? 0,
      droppedNoEvidence,
      matched: tierCounts,
      unmatched: unmatched.size,
      truncated,
      redactions,
      degraded,
    },
    llm: llmOut ? { provider: llmOut.provider, model: llmOut.model, usage: llmOut.usage } : null,
    llmErrors,
    timings,
  };
}
