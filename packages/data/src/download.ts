import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { download, exists, extractZip, sha256File, USER_AGENT } from "./lib/files";
import { loadWikidata } from "./import/loaders";
import { CROSSWALK, ESCO, ONET, STACKOVERFLOW, SURVEY, WIKIDATA } from "./sources/catalog";
import { fetchStackOverflowTags } from "./sources/stackoverflow";
import { readManifest, writeManifest, type Manifest } from "./sources/manifest";

type Log = (message: string) => void;

async function fetchOnet(raw: string, log: Log) {
  const zipPath = join(raw, "onet", "db_31_0_text.zip");
  if (!(await exists(zipPath))) {
    log(`downloading O*NET ${ONET.version}`);
    await download(ONET.url, zipPath);
  }
  const dir = ONET.dir(raw);
  if (!(await exists(join(dir, ONET.files.software)))) {
    log("extracting O*NET");
    await extractZip(zipPath, join(raw, "onet"));
  }
  return sha256File(zipPath);
}

async function fetchCrosswalk(raw: string, log: Log) {
  const path = CROSSWALK.path(raw);
  if (!(await exists(path))) {
    log("downloading ESCO-O*NET crosswalk");
    await download(CROSSWALK.url, path);
  }
  return sha256File(path);
}

async function fetchSurvey(raw: string, log: Log) {
  const path = SURVEY.path(raw);
  const pointer = await (await fetch(SURVEY.pointerUrl, { headers: { "user-agent": USER_AGENT } })).text();
  const expected = pointer.match(/oid sha256:([a-f0-9]{64})/)?.[1];
  if (!expected) throw new Error("could not read the survey's Git LFS pointer");

  if (!(await exists(path)) || (await sha256File(path)) !== expected) {
    log(`downloading Stack Overflow survey ${SURVEY.version} (~120 MB)`);
    await download(SURVEY.url, path);
  }
  const actual = await sha256File(path);
  if (actual !== expected) {
    await rm(path);
    throw new Error(`survey checksum mismatch: expected ${expected}, got ${actual}`);
  }
  return actual;
}

async function fetchWikidata(raw: string, log: Log, refresh: boolean) {
  const path = WIKIDATA.path(raw);
  if (refresh || !(await exists(path))) {
    log("querying Wikidata for technologies with Stack Overflow tags");
    await mkdir(dirname(path), { recursive: true });
    const url = `${WIKIDATA.url}?query=${encodeURIComponent(WIKIDATA.query)}`;
    await download(url, path, { headers: { accept: "text/csv" } });
    const head = (await readFile(path, "utf8")).slice(0, 40);
    if (!head.startsWith("item,label")) throw new Error("Wikidata returned an unexpected response");
  }
  const typedPath = WIKIDATA.typedPath(raw);
  if (refresh || !(await exists(typedPath))) {
    log("querying Wikidata for which of them are typed as technology");
    const url = `${WIKIDATA.url}?query=${encodeURIComponent(WIKIDATA.typedQuery)}`;
    await download(url, typedPath, { headers: { accept: "text/csv" } });
    const head = (await readFile(typedPath, "utf8")).slice(0, 10);
    if (!head.startsWith("item")) throw new Error("Wikidata returned an unexpected response");
  }
  return sha256File(path);
}

async function checkEsco(raw: string) {
  const dir = ESCO.dir(raw);
  const missing: string[] = [];
  for (const file of Object.values(ESCO.files)) {
    if (!(await exists(join(dir, file)))) missing.push(file);
  }
  if (missing.length > 0) {
    throw new Error(
      `ESCO files missing in ${dir}: ${missing.join(", ")}.\n` +
        `Download "ESCO dataset v${ESCO.version}, classification, en, csv" from ${ESCO.url} and unzip it there.`,
    );
  }
  return sha256File(join(dir, ESCO.files.skills));
}

async function fetchStackOverflow(raw: string, log: Log, refresh: boolean) {
  const covered = new Set(
    (await loadWikidata(raw)).map((w) => w.stackoverflowTag).filter((t): t is string => t !== null),
  );
  const path = STACKOVERFLOW.path(raw);
  const { file, pending } = await fetchStackOverflowTags(path, covered, { log, refresh });
  const version = `tags >= ${file.minCount} questions, listed ${file.listedAt.slice(0, 10)}${pending > 0 ? `, ${pending} excerpts pending` : ""}`;
  return { version, sha256: await sha256File(path) };
}

export async function downloadAll(
  raw: string,
  { log = console.log, refreshWikidata = false, refreshStackOverflow = false } = {},
) {
  await mkdir(raw, { recursive: true });
  const previous = await readManifest(raw);
  const now = new Date().toISOString();

  const entry = (key: string, version: string, url: string, license: string, sha256: string) => ({
    version,
    url,
    license,
    sha256,
    fetchedAt: previous[key]?.sha256 === sha256 ? previous[key].fetchedAt : now,
  });

  const manifest: Manifest = {
    esco: entry("esco", ESCO.version, ESCO.url, ESCO.license, await checkEsco(raw)),
    onet: entry("onet", ONET.version, ONET.url, ONET.license, await fetchOnet(raw, log)),
    crosswalk: entry("crosswalk", CROSSWALK.version, CROSSWALK.url, CROSSWALK.license, await fetchCrosswalk(raw, log)),
    survey: entry("survey", SURVEY.version, SURVEY.url, SURVEY.license, await fetchSurvey(raw, log)),
    wikidata: entry(
      "wikidata",
      WIKIDATA.version,
      WIKIDATA.url,
      WIKIDATA.license,
      await fetchWikidata(raw, log, refreshWikidata),
    ),
  };
  const so = await fetchStackOverflow(raw, log, refreshStackOverflow);
  manifest.stackoverflow = entry("stackoverflow", so.version, STACKOVERFLOW.url, STACKOVERFLOW.license, so.sha256);

  await writeManifest(raw, manifest);
  return manifest;
}
