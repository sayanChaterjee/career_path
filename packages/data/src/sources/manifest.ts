import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { exists } from "../lib/files";

export const SourceEntry = z.object({
  version: z.string(),
  url: z.string(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  fetchedAt: z.string(),
  license: z.string(),
});
export type SourceEntry = z.infer<typeof SourceEntry>;

export const Manifest = z.record(z.string(), SourceEntry);
export type Manifest = z.infer<typeof Manifest>;

export async function readManifest(raw: string): Promise<Manifest> {
  const path = join(raw, "manifest.json");
  if (!(await exists(path))) return {};
  return Manifest.parse(JSON.parse(await readFile(path, "utf8")));
}

export async function writeManifest(raw: string, manifest: Manifest): Promise<void> {
  await writeFile(join(raw, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}
