import { createDb } from "@careerpath/db";
import { downloadAll } from "./download";
import { embedRoleTitles, embedSkills } from "./embed";
import { runImport } from "./import/run";
import { join } from "node:path";
import { rawDir, repoRoot } from "./lib/paths";
import { writeReport } from "./report";
import { verify } from "./verify";

const command = process.argv[2];
const flags = new Set(process.argv.slice(3));
const raw = rawDir();

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  return url;
}

async function main() {
  switch (command) {
    case "download": {
      const manifest = await downloadAll(raw, {
        refreshWikidata: flags.has("--refresh-wikidata"),
        refreshStackOverflow: flags.has("--refresh-stackoverflow"),
      });
      for (const [name, entry] of Object.entries(manifest)) {
        console.log(
          `${name.padEnd(10)} ${entry.version.padEnd(14)} sha256 ${entry.sha256.slice(0, 16)}`,
        );
      }
      return;
    }
    case "import": {
      const { db, close } = createDb(databaseUrl());
      try {
        const started = Date.now();
        const result = await runImport(db, raw);
        console.log(
          `import #${result.importId} done in ${((Date.now() - started) / 1000).toFixed(1)}s`,
        );
        console.table(result.stats);
      } finally {
        await close();
      }
      return;
    }
    case "embed": {
      const { db, close } = createDb(databaseUrl());
      try {
        await embedSkills(db, raw);
        await embedRoleTitles(db, raw);
      } finally {
        await close();
      }
      return;
    }
    case "verify": {
      const { db, close } = createDb(databaseUrl());
      try {
        const checks = await verify(db, { full: !flags.has("--fixture"), raw });
        for (const c of checks) {
          const mark = c.ok ? "PASS" : c.level === "error" ? "FAIL" : "WARN";
          console.log(`${mark}  ${c.name}: ${c.detail}`);
        }
        const failed = checks.filter((c) => !c.ok && c.level === "error");
        if (failed.length > 0) {
          console.error(`\n${failed.length} check(s) failed`);
          process.exitCode = 1;
        }
      } finally {
        await close();
      }
      return;
    }
    case "report": {
      const { db, close } = createDb(databaseUrl());
      try {
        const path = join(repoRoot, "docs", "taxonomy-review.md");
        await writeReport(db, path);
        console.log(`wrote ${path}`);
      } finally {
        await close();
      }
      return;
    }
    default:
      console.error("usage: cli <download|import|embed|verify|report>");
      process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message.split("\nparams:")[0] : err);
  for (let cause = (err as { cause?: unknown })?.cause; cause; ) {
    console.error(`caused by: ${cause instanceof Error ? cause.message : String(cause)}`);
    cause = (cause as { cause?: unknown }).cause;
  }
  process.exitCode = 1;
});
