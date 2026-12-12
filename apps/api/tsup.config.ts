import { readFileSync } from "node:fs";
import { defineConfig } from "tsup";

const workspacePackages = ["../../packages/db", "../../packages/contracts", "../../packages/data"];
const external = workspacePackages.flatMap((dir) =>
  Object.keys(JSON.parse(readFileSync(`${dir}/package.json`, "utf8")).dependencies ?? {}),
);

export default defineConfig({
  entry: {
    main: "src/main.ts",
    "parse-worker": "src/modules/resumes/extraction/parse-worker.ts",
  },
  format: ["esm"],
  platform: "node",
  target: "node22",
  sourcemap: true,
  clean: true,
  noExternal: [/^@careerpath\//],
  external: external.map((name) => new RegExp(`^${name}(/.*)?$`)),
});
