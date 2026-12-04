import { eq } from "drizzle-orm";
import { schema, type Database } from "@careerpath/db";
import { defaultSeeds, type Seeds } from "../seed";
import { readManifest } from "../sources/manifest";
import { buildTaxonomy, defaultBuildOptions, type BuildOptions, type BuiltTaxonomy } from "./build";
import { loadSources } from "./loaders";
import { persistTaxonomy } from "./persist";

export interface ImportOptions {
  seeds?: Seeds;
  build?: BuildOptions;
  log?: (message: string) => void;
}

export interface ImportResult {
  importId: number;
  graphVersion: number;
  stats: Record<string, number>;
  built: BuiltTaxonomy;
}

export async function runImport(db: Database, raw: string, options: ImportOptions = {}): Promise<ImportResult> {
  const log = options.log ?? console.log;
  const manifest = await readManifest(raw);
  const sources = Object.fromEntries(
    Object.entries(manifest).map(([k, v]) => [k, { version: v.version, sha256: v.sha256 }]),
  );

  const [record] = await db
    .insert(schema.dataImports)
    .values({ sources })
    .returning({ id: schema.dataImports.id });
  const importId = record!.id;

  try {
    log("reading sources");
    const data = await loadSources(raw);
    log("building taxonomy");
    const built = buildTaxonomy(data, options.seeds ?? defaultSeeds, options.build ?? defaultBuildOptions);
    log("writing to database");
    const { graphVersion } = await persistTaxonomy(db, built);
    const stats = { ...built.stats, graph_version: graphVersion };

    await db
      .update(schema.dataImports)
      .set({ status: "succeeded", stats, finishedAt: new Date() })
      .where(eq(schema.dataImports.id, importId));
    return { importId, graphVersion, stats, built };
  } catch (err) {
    await db
      .update(schema.dataImports)
      .set({ status: "failed", error: err instanceof Error ? err.message : String(err), finishedAt: new Date() })
      .where(eq(schema.dataImports.id, importId));
    throw err;
  }
}
