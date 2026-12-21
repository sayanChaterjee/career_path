export const MAX_TEXT_CHARS = 40_000;
export const MIN_TEXT_CHARS = 200;

const INVISIBLE = new RegExp("[\\u00ad\\u200b-\\u200d\\ufeff]", "g");
const HORIZONTAL_SPACE = new RegExp("[ \\t\\f\\v\\u00a0]+", "g");

export function cleanText(raw: string): { text: string; truncated: boolean } {
  let text = raw
    .normalize("NFKC")
    .replaceAll(String.fromCharCode(0), "")
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE, "")
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
    .replace(HORIZONTAL_SPACE, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const truncated = text.length > MAX_TEXT_CHARS;
  if (truncated) text = text.slice(0, MAX_TEXT_CHARS);
  return { text, truncated };
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const URL_LIKE =
  /\b(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)*[a-z0-9-]+\.(?:com|in|io|dev|me|org|net|co|app|tech|xyz|site|ai|page|so)\/\S*|\b(?:[a-z0-9-]+\.)+(?:github\.io|vercel\.app|netlify\.app|pages\.dev)\b\S*/gi;
const PHONE_CANDIDATE = /(?<![\p{L}\p{N}])\+?\(?\d[\d\s().-]{7,18}\d(?![\p{L}\p{N}])/gu;
const YEAR_RANGE = /^(?:19|20)\d{2}\s*[-–.]\s*(?:19|20)\d{2}$/;

function looksLikePhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) return false;
  if (YEAR_RANGE.test(candidate.trim())) return false;
  if (/^(?:19|20)\d{2}\D/.test(candidate) && /\D(?:19|20)\d{2}$/.test(candidate)) return false;
  return true;
}

const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u;
const NOT_A_NAME = new Set(
  (
    "resume curriculum vitae cv bio biodata profile summary contact objective about experience " +
    "education skills projects engineer engineering developer development manager analyst " +
    "designer consultant intern scientist architect administrator admin lead senior junior " +
    "principal staff head director officer specialist associate executive software data full " +
    "stack frontend backend devops cloud technical professional machine learning web mobile " +
    "network security systems product project quality assurance support it"
  ).split(" "),
);

export function detectName(text: string): string | null {
  const first = text.split("\n").find((l) => l.trim() !== "");
  if (!first) return null;
  const head = first.split(/\s[-–—|•·]\s|[|•·,:]/)[0]!.trim();
  const words = head.split(/\s+/);
  if (words.length < 2 || words.length > 4 || head.length > 40) return null;
  if (!words.every((w) => NAME_WORD.test(w))) return null;
  if (words.some((w) => NOT_A_NAME.has(w.toLowerCase().replace(/[.'’-]/g, "")))) return null;
  return head;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redactPii(text: string): { text: string; redactions: number } {
  let redactions = 0;
  const name = detectName(text);
  const named = name
    ? text.replace(
        new RegExp(
          `(?<![\\p{L}\\p{N}])${name.split(/\s+/).map(escapeRegExp).join("\\s+")}(?![\\p{L}\\p{N}])`,
          "giu",
        ),
        () => {
          redactions++;
          return "[name]";
        },
      )
    : text;
  const out = named
    .replace(EMAIL, () => {
      redactions++;
      return "[email]";
    })
    .replace(URL_LIKE, () => {
      redactions++;
      return "[link]";
    })
    .replace(PHONE_CANDIDATE, (m) => {
      if (!looksLikePhone(m)) return m;
      redactions++;
      return "[phone]";
    });
  return { text: out, redactions };
}

export type FoldedText = { folded: string; offsets: number[] };

export function fold(text: string): FoldedText {
  const chars: string[] = [];
  const offsets: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const lower = text[i]!.toLowerCase();
    if (/[\p{L}\p{N}+#]/u.test(lower)) {
      if (pendingSpace && chars.length > 0) {
        chars.push(" ");
        offsets.push(i);
      }
      pendingSpace = false;
      chars.push(lower);
      offsets.push(i);
    } else {
      pendingSpace = true;
    }
  }
  return { folded: chars.join(""), offsets };
}

export function foldString(value: string): string {
  return fold(value).folded;
}

function containsBounded(haystack: string, needle: string, from = 0): number {
  let idx = haystack.indexOf(needle, from);
  while (idx !== -1) {
    const before = idx === 0 || haystack[idx - 1] === " ";
    const end = idx + needle.length;
    const after = end === haystack.length || haystack[end] === " ";
    if (before && after) return idx;
    idx = haystack.indexOf(needle, idx + 1);
  }
  return -1;
}

export type EvidenceMatch = { start: number; quote: string };

export function locateEvidence(
  source: FoldedText,
  original: string,
  evidence: string,
): EvidenceMatch | null {
  const parts = evidence
    .split(/\.{3}|…/)
    .map(foldString)
    .filter((p) => p.length > 0);
  if (parts.length === 0 || parts.join(" ").length < 2) return null;

  let cursor = 0;
  let first = -1;
  let lastEnd = -1;
  for (const part of parts) {
    const idx = containsBounded(source.folded, part, cursor);
    if (idx === -1) return null;
    if (first === -1) first = idx;
    else if (idx - lastEnd > 400) return null;
    lastEnd = idx + part.length;
    cursor = lastEnd;
  }
  const start = source.offsets[first]!;
  const end = source.offsets[lastEnd - 1]! + 1;
  return { start, quote: original.slice(start, end) };
}

export function mentionsName(evidence: string, names: string[]): boolean {
  const folded = foldString(evidence);
  return names.some((name) => {
    const n = foldString(name);
    return n.length > 0 && containsBounded(folded, n) !== -1;
  });
}

export function lineAround(text: string, start: number, end: number, max = 200): string {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const nl = text.indexOf("\n", end);
  const lineEnd = nl === -1 ? text.length : nl;
  let a = lineStart;
  let b = lineEnd;
  if (b - a > max) {
    a = Math.max(lineStart, start - Math.floor((max - (end - start)) / 2));
    b = Math.min(lineEnd, a + max);
  }
  return text.slice(a, b).trim();
}
