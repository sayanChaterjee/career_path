import { readFileSync } from "node:fs";
import { defineConfig } from "tsup";

// Bundle the API into dist/. Workspace packages (@careerpath/*) export
// TypeScript source, so they are inlined. Every npm dependency, including the
// ones those workspace packages bring (pg, drizzle-orm, ...), stays external
// and is loaded from node_modules at runtime.
const workspacePackages = ["../../packages/db", "../../packages/contracts"];
const external = workspacePackages.flatMap((dir) =>
  Object.keys(JSON.parse(readFileSync(`${dir}/package.json`, "utf8")).dependencies ?? {}),
);

export default defineConfig({
  entry: ["src/main.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  sourcemap: true,
  clean: true,
  noExternal: [/^@careerpath\//],
  external: external.map((name) => new RegExp(`^${name}(/.*)?$`)),
});
