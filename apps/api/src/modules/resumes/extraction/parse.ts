import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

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

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new ExtractionError("parse_timeout", `${what} took longer than ${ms} ms`)),
        ms,
      );
    }),
  ]);
}

export type Parsed = { text: string; pageCount: number | null };

export async function parseDocument(
  bytes: Buffer,
  type: SourceType,
  timeoutMs = 20_000,
): Promise<Parsed> {
  try {
    if (type === "pdf") {
      const run = async () => {
        const pdf = await getDocumentProxy(new Uint8Array(bytes));
        try {
          const { totalPages, text } = await extractText(pdf, { mergePages: true });
          return { text, pageCount: totalPages };
        } finally {
          await pdf.cleanup();
        }
      };
      return await withTimeout(run(), timeoutMs, "PDF parsing");
    }
    if (type === "docx") {
      const { value } = await withTimeout(
        mammoth.extractRawText({ buffer: bytes }),
        timeoutMs,
        "DOCX parsing",
      );
      return { text: value, pageCount: null };
    }
    return { text: bytes.toString("utf8"), pageCount: null };
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError("unreadable_file", `Could not read the ${type.toUpperCase()} file`);
  }
}
