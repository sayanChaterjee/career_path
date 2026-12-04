import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { isVersionTag } from "../import/stackoverflow";
import { exists, USER_AGENT } from "../lib/files";
import { STACKOVERFLOW } from "./catalog";

export const TagsFile = z.object({
  minCount: z.number(),
  listedAt: z.string(),
  tags: z.array(z.object({ name: z.string(), count: z.number() })),
  wikis: z.record(z.string(), z.string().nullable()),
});
export type TagsFile = z.infer<typeof TagsFile>;

type Page<T> = {
  items?: T[];
  has_more?: boolean;
  quota_remaining?: number;
  backoff?: number;
  error_id?: number;
  error_name?: string;
  error_message?: string;
};

export class QuotaExhausted extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createClient(fetchImpl: typeof fetch = fetch, pauseMs = 150) {
  let quota = Infinity;
  return {
    get quota() {
      return quota;
    },
    async get<T>(path: string, params: Record<string, string>): Promise<Page<T>> {
      if (quota <= STACKOVERFLOW.quotaReserve) throw new QuotaExhausted(`quota left: ${quota}`);
      const query = new URLSearchParams({ site: "stackoverflow", ...params });
      const res = await fetchImpl(`${STACKOVERFLOW.api}${path}?${query}`, {
        headers: { "user-agent": USER_AGENT, "accept-encoding": "gzip" },
      });
      const body = (await res.json()) as Page<T>;
      if (body.error_id !== undefined) {
        if (body.error_id === 502 || body.error_name === "throttle_violation") {
          throw new QuotaExhausted(body.error_message ?? "throttled");
        }
        throw new Error(`Stack Exchange API ${path}: ${body.error_name}: ${body.error_message}`);
      }
      quota = body.quota_remaining ?? quota;
      await sleep(body.backoff ? body.backoff * 1000 : pauseMs);
      return body;
    },
  };
}

type Client = ReturnType<typeof createClient>;

export async function listPopularTags(client: Client, minCount: number) {
  const tags = new Map<string, number>();
  type Tag = { name: string; count: number };
  const params = (extra: Record<string, string>) => ({
    order: "desc",
    sort: "popular",
    pagesize: "100",
    ...extra,
  });
  let max: number | undefined;
  for (;;) {
    const body = await client.get<Tag>("/tags", params({ min: String(minCount), ...(max === undefined ? {} : { max: String(max) }) }));
    for (const t of body.items ?? []) tags.set(t.name, t.count);
    const last = body.items?.at(-1)?.count;
    if (!body.has_more || last === undefined) break;
    if (last !== max) {
      max = last;
      continue;
    }
    for (let page = 2, more = true; more; page++) {
      if (page > 25) throw new Error(`more than 2,500 tags share the count ${last}`);
      const tied = await client.get<Tag>("/tags", params({ min: String(last), max: String(last), page: String(page) }));
      for (const t of tied.items ?? []) tags.set(t.name, t.count);
      more = tied.has_more ?? false;
    }
    if (last - 1 < minCount) break;
    max = last - 1;
  }
  return [...tags].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function wikiCandidates(file: TagsFile, covered: Set<string>): string[] {
  const names = new Set(file.tags.map((t) => t.name));
  return file.tags
    .filter((t) => !covered.has(t.name) && !(t.name in file.wikis))
    .filter((t) => !isVersionTag(t.name) || !names.has(t.name.replace(/-?(\d+(\.\d+)*|\d+\.x)$/, "").replace(/-v$/, "")))
    .map((t) => t.name);
}

async function save(path: string, file: TagsFile) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.part`, JSON.stringify(file));
  await rename(`${path}.part`, path);
}

export async function readTagsFile(path: string): Promise<TagsFile | undefined> {
  if (!(await exists(path))) return undefined;
  return TagsFile.parse(JSON.parse(await readFile(path, "utf8")));
}

export async function fetchStackOverflowTags(
  path: string,
  covered: Set<string>,
  {
    log = console.log,
    refresh = false,
    client = createClient(),
    minCount = STACKOVERFLOW.minCount,
  }: { log?: (m: string) => void; refresh?: boolean; client?: Client; minCount?: number } = {},
): Promise<{ file: TagsFile; pending: number }> {
  const previous = await readTagsFile(path);
  let file = previous;
  if (!file || refresh || file.minCount !== minCount) {
    log(`listing Stack Overflow tags with at least ${minCount} questions`);
    const tags = await listPopularTags(client, minCount);
    file = { minCount, listedAt: new Date().toISOString(), tags, wikis: previous?.wikis ?? {} };
    await save(path, file);
    log(`${tags.length} tags listed`);
  }

  const todo = wikiCandidates(file, covered);
  if (todo.length > 0) log(`fetching wiki excerpts for ${todo.length} tags not covered by Wikidata`);
  let done = 0;
  try {
    for (let i = 0; i < todo.length; i += STACKOVERFLOW.wikiBatch) {
      const batch = todo.slice(i, i + STACKOVERFLOW.wikiBatch);
      const body = await client.get<{ tag_name: string; excerpt?: string }>(
        `/tags/${batch.map(encodeURIComponent).join(";")}/wikis`,
        {},
      );
      const found = new Map((body.items ?? []).map((w) => [w.tag_name, w.excerpt ?? null]));
      for (const name of batch) file.wikis[name] = found.get(name) ?? null;
      done += batch.length;
      await save(path, file);
      if (done % 1000 < STACKOVERFLOW.wikiBatch) log(`excerpts ${done}/${todo.length}, quota left ${client.quota}`);
    }
  } catch (err) {
    if (!(err instanceof QuotaExhausted)) throw err;
    log(`Stack Exchange quota reached (${err.message}); ${todo.length - done} tags left. Run data:download again tomorrow to finish.`);
  }
  return { file, pending: todo.length - done };
}
