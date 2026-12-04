export interface StackOverflowTag {
  name: string;
  count: number;
  excerpt: string | null;
}

export interface DerivedTagSkill {
  label: string;
  aliases: string[];
  viaPrefix: boolean;
}

const ENTITIES: Record<string, string> = { "&#39;": "'", "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };

export function decodeExcerpt(value: string): string {
  return value
    .replace(/&#39;|&quot;|&amp;|&lt;|&gt;|&nbsp;/g, (m) => ENTITIES[m]!)
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const compact = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, "");

const WORD = /[\p{L}\p{N}][\p{L}\p{N}+#.']*[\p{L}\p{N}+#]|[\p{L}\p{N}]/gu;

const ARTICLES = new Set(["a", "an", "the"]);

const VENDORS = new Set(["Apache", "Google", "Microsoft", "Amazon", "AWS", "Azure", "Oracle", "IBM", "Adobe", "Atlassian", "JetBrains", "Eclipse"]);

const TECH_WORDS =
  /\b(library|libraries|framework|tool|toolkit|platform|language|database|service|api|apis|sdk|engine|server|software|application|app|protocol|format|package|plugin|extension|ide|editor|runtime|compiler|interpreter|cloud|open[- ]source|environment|components?|module|cli|command[- ]line|orm|driver|browser|operating system|container|orchestration|client|pattern|methodology|system|tools?)s?\b/i;

const CONCEPT = /\brefers? to\b|\bthe term\b|\bcovers\b|\bbroadly\b/i;

const VERSIONED = /^(.+?)-?(\d+(\.\d+)*|\d+\.x)$/;

export function isVersionTag(name: string): boolean {
  return /-\d+(\.\d+)*$|\d+\.x$|-v\d+$/.test(name);
}

function strongName(label: string): boolean {
  return label.split(/\s+/).some((w) => /\p{Lu}.*\p{Lu}/u.test(w) || /\p{N}/u.test(w) || /[+#.]/.test(w.slice(1)));
}

function firstSentence(text: string): string {
  const m = text.match(/^(.+?[.!?])(\s|$)/);
  return m ? m[1]! : text;
}

export function deriveTagSkill(tag: StackOverflowTag): DerivedTagSkill | null {
  if (!tag.excerpt) return null;
  const text = decodeExcerpt(tag.excerpt);
  const target = compact(tag.name);
  if (target.length === 0) return null;

  const words = [...text.matchAll(WORD)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
  const find = (goal: string) => {
    for (let i = 0; i < words.length; i++) {
      let joined = "";
      for (let n = 0; n < 5 && i + n < words.length; n++) {
        const w = words[i + n]!;
        if (n > 0 && !/^[\s-]*$/.test(text.slice(words[i + n - 1]!.end, w.start))) break;
        joined += compact(w.text);
        if (joined === goal) return { from: i, to: i + n };
        if (!goal.startsWith(joined)) break;
      }
    }
    return undefined;
  };

  let match = find(target);
  let viaPrefix = false;
  const rest = tag.name.includes("-") ? compact(tag.name.slice(tag.name.indexOf("-") + 1)) : "";
  if (!match && rest.length >= 3) {
    match = find(rest);
    viaPrefix = match !== undefined;
  }
  if (!match) return null;

  let label = text.slice(words[match.from]!.start, words[match.to]!.end).replace(/'s$/, "");
  const before = words[match.from - 1]?.text;
  const lowercase = label === label.toLowerCase();

  const first = firstSentence(text);
  if (before && ARTICLES.has(before.toLowerCase())) return null;
  if (CONCEPT.test(first)) return null;
  if (!strongName(label)) {
    if (!TECH_WORDS.test(first)) return null;
    const tail = text.slice(words[match.to]!.end);
    const next = tail.match(/^\s+(\w+)/)?.[1];
    const expanded = /^\s*\([^)]{2,60}\)/.test(tail);
    if (lowercase && label.includes("-")) return null;
    if (next !== "is" && !(lowercase && expanded)) return null;
  }

  const aliases = new Set<string>();
  if (before && VENDORS.has(before)) {
    aliases.add(label);
    label = `${before} ${label}`;
  }

  const after = text.slice(words[match.to]!.end);
  const inner = after.match(/^\s*\(([^)]{2,60})\)/);
  const expansion = inner?.[1]?.trim();
  if (expansion && !/["']| and | or /.test(expansion) && expansion.split(/\s+/).length <= 5) aliases.add(expansion);

  const prefix = text.slice(0, words[match.from]!.start);
  if (/\(\s*$/.test(prefix)) {
    const phrase = prefix.replace(/\(\s*$/, "").trim().split(/\s+/).reverse();
    const taken: string[] = [];
    for (const w of phrase) {
      if (!/^\p{Lu}/u.test(w) || taken.length >= 6) break;
      taken.unshift(w);
    }
    if (taken[0] && ARTICLES.has(taken[0].toLowerCase())) taken.shift();
    if (taken.length >= 2) aliases.add(taken.join(" "));
  }

  aliases.add(tag.name.replace(/-/g, " "));
  aliases.add(tag.name);
  const versioned = tag.name.match(VERSIONED);
  if (versioned && isVersionTag(tag.name)) aliases.add(versioned[1]!.replace(/-/g, " "));
  if (/^\p{Lu}{2,4}$/u.test(label) && expansion && aliases.has(expansion)) {
    aliases.delete(expansion);
    aliases.add(label);
    label = expansion;
  }
  const longForm = [...aliases].find((a) => a !== tag.name && /\s/.test(a) && /^\p{Lu}/u.test(a) && a.split(/\s+/).length >= 2);
  if (/^\p{Lu}{2,4}$/u.test(label) && longForm && compact(longForm.split(/\s+/).map((w) => w[0]).join("")) === compact(label)) {
    aliases.delete(longForm);
    aliases.add(label);
    label = longForm;
  }
  aliases.delete(label);
  return { label, aliases: [...aliases], viaPrefix };
}
