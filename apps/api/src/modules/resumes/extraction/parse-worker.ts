import { parentPort, workerData } from "node:worker_threads";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

type Input = { bytes: Uint8Array; type: "pdf" | "docx" };

async function run({ bytes, type }: Input) {
  if (type === "pdf") {
    const pdf = await getDocumentProxy(bytes);
    try {
      const { totalPages, text } = await extractText(pdf, { mergePages: true });
      return { text, pageCount: totalPages };
    } finally {
      await pdf.cleanup();
    }
  }
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return { text: value, pageCount: null };
}

run(workerData as Input).then(
  (parsed) => parentPort?.postMessage({ ok: true, parsed }),
  () => parentPort?.postMessage({ ok: false }),
);
