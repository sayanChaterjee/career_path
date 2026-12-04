const QUALIFIER = /\s*\((computer programming|programming language|software|framework)\)\s*$/i;

export function normalizeAlias(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[\s_]+/g, " ")
    .replace(/^[\s"'.,;:]+|[\s"'.,;:]+$/g, "")
    .trim();
}

export function baseLabel(value: string): string {
  return normalizeAlias(value.replace(QUALIFIER, ""));
}

export function nameVariants(raw: string): string[] {
  const variants = new Set<string>();
  const add = (v: string) => {
    const n = normalizeAlias(v);
    if (n.length > 0) variants.add(n);
  };

  add(raw);
  add(raw.replace(QUALIFIER, ""));

  const withoutSuffix = raw.replace(/\s+(software|programming language|language|framework)$/i, "");
  add(withoutSuffix);

  const paren = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (paren?.[1] && paren[2]) {
    add(paren[1]);
    add(paren[2]);
  }

  for (const part of raw.split(/\s+\/\s+|\s*;\s*/)) add(part);

  for (const token of withoutSuffix.split(/\s+/)) {
    if (/^[A-Z][A-Z0-9+#.]{1,}$/.test(token) && token.length >= 2) add(token);
  }

  return [...variants];
}

export function splitMulti(value: string | undefined, separator: RegExp | string = /\r?\n|\|/): string[] {
  if (!value) return [];
  return value
    .split(separator)
    .map((v) => v.trim())
    .filter((v) => v.length > 0 && v !== "NA");
}
