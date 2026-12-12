import { Worker } from "node:worker_threads";

export type SourceType = "pdf" | "docx" | "text";

export class ExtractionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

const PDF_MAGIC = Buffer.from("%PDF-");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);

export function sniffType(bytes: Buffer): SourceType | null {
  if (bytes.subarray(0, 1024).includes(PDF_MAGIC)) return "pdf";
  if (bytes.subarray(0, 4).equals(ZIP_MAGIC)) {
    return bytes.includes(Buffer.from("word/")) ? "docx" : null;
  }
  if (bytes.subarray(0, 4).equals(OLE_MAGIC)) return null;
  if (bytes.includes(0)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return "text";
  } catch {
    return null;
  }
}

export type ZipLimits = { maxEntries: number; maxExpandedBytes: number; maxRatio: number };

export const ZIP_LIMITS: ZipLimits = {
  maxEntries: 1_000,
  maxExpandedBytes: 25 * 1024 * 1024,
  maxRatio: 100,
};

export type ZipVerdict = "ok" | "unreadable" | "too_large";

export function zipVerdict(bytes: Buffer, limits: ZipLimits = ZIP_LIMITS): ZipVerdict {
  const from = Math.max(0, bytes.length - 65_557);
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < from || end + 22 > bytes.length) return "unreadable";
  const entries = bytes.readUInt16LE(end + 10);
  const dirOffset = bytes.readUInt32LE(end + 16);
  if (entries > limits.maxEntries || entries === 0xffff || dirOffset === 0xffffffff)
    return "too_large";
  let at = dirOffset;
  let expanded = 0;
  for (let i = 0; i < entries; i++) {
    if (at + 46 > bytes.length || bytes.readUInt32LE(at) !== 0x02014b50) return "unreadable";
    const compressed = bytes.readUInt32LE(at + 20);
    const size = bytes.readUInt32LE(at + 24);
    if (size === 0xffffffff || compressed === 0xffffffff) return "too_large";
    if (size > Math.max(compressed, 1024) * limits.maxRatio) return "too_large";
    expanded += size;
    if (expanded > limits.maxExpandedBytes) return "too_large";
    at +=
      46 + bytes.readUInt16LE(at + 28) + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return "ok";
}

export type Parsed = { text: string; pageCount: number | null };

export type ParseLimits = { timeoutMs: number; memoryMb: number };

const workerUrl = new URL(
  import.meta.url.endsWith(".ts") ? "./parse-worker.ts" : "./parse-worker.js",
  import.meta.url,
);

function inWorker(bytes: Buffer, type: "pdf" | "docx", { timeoutMs, memoryMb }: ParseLimits) {
  return new Promise<Parsed>((resolve, reject) => {
    const unreadable = () =>
      new ExtractionError("unreadable_file", `Could not read the ${type.toUpperCase()} file`);
    const worker = new Worker(workerUrl, {
      workerData: { bytes: new Uint8Array(bytes), type },
      resourceLimits: { maxOldGenerationSizeMb: memoryMb, maxYoungGenerationSizeMb: 16 },
      stdout: true,
      stderr: true,
    });
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      fn();
    };
    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            new ExtractionError("parse_timeout", `${type.toUpperCase()} parsing took too long`),
          ),
        ),
      timeoutMs,
    );
    worker.once("message", (msg: { ok: boolean; parsed?: Parsed }) =>
      finish(() => (msg.ok && msg.parsed ? resolve(msg.parsed) : reject(unreadable()))),
    );
    worker.once("error", (err: NodeJS.ErrnoException) =>
      finish(() =>
        reject(
          err.code === "ERR_WORKER_OUT_OF_MEMORY"
            ? new ExtractionError("file_too_complex", "The file needs too much memory to read")
            : unreadable(),
        ),
      ),
    );
    worker.once("exit", () => finish(() => reject(unreadable())));
  });
}

export async function parseDocument(
  bytes: Buffer,
  type: SourceType,
  limits: ParseLimits = { timeoutMs: 20_000, memoryMb: 128 },
): Promise<Parsed> {
  if (type === "text") return { text: bytes.toString("utf8"), pageCount: null };
  if (type === "docx") {
    const verdict = zipVerdict(bytes);
    if (verdict === "unreadable")
      throw new ExtractionError("unreadable_file", "Could not read the DOCX file");
    if (verdict === "too_large")
      throw new ExtractionError("file_too_complex", "The DOCX file expands too far to read safely");
  }
  return inWorker(bytes, type, limits);
}
