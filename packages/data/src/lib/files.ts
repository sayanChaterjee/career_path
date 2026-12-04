import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, stat } from "node:fs/promises";
import { dirname, join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";

export const USER_AGENT = "careerpath-data-pipeline/0.1";

export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

export async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function download(url: string, dest: string, init: RequestInit = {}): Promise<void> {
  await mkdir(dirname(dest), { recursive: true });
  const res = await fetch(url, {
    ...init,
    headers: { "user-agent": USER_AGENT, ...(init.headers ?? {}) },
    redirect: "follow",
  });
  if (!res.ok || !res.body) throw new Error(`GET ${url} failed: ${res.status} ${res.statusText}`);
  const tmp = `${dest}.part`;
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(tmp));
  await rename(tmp, dest);
}

export async function extractZip(zipPath: string, destDir: string): Promise<string[]> {
  const root = resolve(destDir);
  const zip = await yauzl.openPromise(zipPath);
  const written: string[] = [];
  try {
    for await (const entry of zip.eachEntry()) {
      const target = resolve(join(root, normalize(entry.fileName)));
      if (target !== root && !target.startsWith(root + sep)) {
        throw new Error(`refusing to extract ${entry.fileName}: path escapes ${destDir}`);
      }
      if (entry.fileName.endsWith("/")) {
        await mkdir(target, { recursive: true });
        continue;
      }
      await mkdir(dirname(target), { recursive: true });
      const stream = await zip.openReadStreamPromise(entry);
      await pipeline(stream, createWriteStream(target));
      written.push(target);
    }
  } finally {
    await zip.close();
  }
  return written;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
