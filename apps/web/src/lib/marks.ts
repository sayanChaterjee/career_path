export type Segment<T> = { text: string; mark: T | null };

export function segments<T>(
  text: string,
  marks: { phrase: string; mark: T; exact?: boolean }[],
): Segment<T>[] {
  const lower = text.toLowerCase();
  const ranges: { start: number; end: number; mark: T }[] = [];
  const sorted = [...marks].sort(
    (a, b) => Number(!!a.exact) - Number(!!b.exact) || b.phrase.length - a.phrase.length,
  );
  for (const { phrase, mark, exact } of sorted) {
    const haystack = exact ? text : lower;
    const needle = exact ? phrase.trim() : phrase.trim().toLowerCase();
    if (!needle) continue;
    for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
      const start = at;
      const end = at + needle.length;
      if (cutsWord(lower, start, end) || ranges.some((r) => start < r.end && end > r.start))
        continue;
      ranges.push({ start, end, mark });
      break;
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const out: Segment<T>[] = [];
  let i = 0;
  for (const r of ranges) {
    if (r.start > i) out.push({ text: text.slice(i, r.start), mark: null });
    out.push({ text: text.slice(r.start, r.end), mark: r.mark });
    i = r.end;
  }
  if (i < text.length) out.push({ text: text.slice(i), mark: null });
  return out;
}

const WORD = /[\p{L}\p{N}]/u;

function cutsWord(text: string, start: number, end: number) {
  const joined = (a?: string, b?: string) => !!a && !!b && WORD.test(a) && WORD.test(b);
  return joined(text[start - 1], text[start]) || joined(text[end - 1], text[end]);
}
