import { fileURLToPath } from "node:url";
import { join } from "node:path";

export const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

export function rawDir(): string {
  return process.env.DATA_RAW_DIR || join(repoRoot, "data", "raw");
}
