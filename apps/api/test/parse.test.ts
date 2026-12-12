import { describe, expect, it } from "vitest";
import { parseDocument, sniffType, zipVerdict } from "../src/modules/resumes/extraction/parse";
import { minimalPdf } from "./helpers/pdf";

describe("sniffType", () => {
  it("detects PDF, DOCX and UTF-8 text by content, not by name", () => {
    expect(sniffType(minimalPdf(["hello"]))).toBe("pdf");
    expect(
      sniffType(
        Buffer.concat([
          Buffer.from([0x50, 0x4b, 0x03, 0x04]),
          Buffer.from("....word/document.xml"),
        ]),
      ),
    ).toBe("docx");
    expect(sniffType(Buffer.from("Plain résumé text"))).toBe("text");
  });

  it("rejects legacy .doc, other zips, binaries and invalid UTF-8", () => {
    expect(sniffType(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1]))).toBeNull();
    expect(
      sniffType(
        Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("xl/workbook.xml")]),
      ),
    ).toBeNull();
    expect(sniffType(Buffer.from([0x41, 0x00, 0x42]))).toBeNull();
    expect(sniffType(Buffer.from([0xc3, 0x28]))).toBeNull();
  });
});

describe("parseDocument", () => {
  it("extracts text from a PDF", async () => {
    const pdf = minimalPdf(["Backend Engineer", "Skills: Go, PostgreSQL, Kafka"]);
    const parsed = await parseDocument(pdf, "pdf");
    expect(parsed.pageCount).toBe(1);
    expect(parsed.text).toContain("Backend Engineer");
    expect(parsed.text).toContain("PostgreSQL");
  });

  it("reports an unreadable file instead of crashing", async () => {
    await expect(parseDocument(Buffer.from("%PDF-1.4 garbage"), "pdf")).rejects.toMatchObject({
      code: "unreadable_file",
    });
    await expect(parseDocument(Buffer.from("PK\u0003\u0004word/"), "docx")).rejects.toMatchObject({
      code: "unreadable_file",
    });
  });
});

async function docx(paragraphs: number, extra: Record<string, string> = {}) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const para = (i: number) =>
    `<w:p><w:r><w:t>Line ${i}: Go, PostgreSQL and Kafka</w:t></w:r></w:p>`;
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${Array.from({ length: paragraphs }, (_, i) => para(i)).join("")}</w:body></w:document>`,
  );
  for (const [name, body] of Object.entries(extra)) zip.file(name, body);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

describe("hostile files", () => {
  it("reads an ordinary DOCX in an isolated thread", async () => {
    const parsed = await parseDocument(await docx(40), "docx");
    expect(parsed.text).toContain("PostgreSQL");
  });

  it("refuses a DOCX whose zip index promises far more than it holds", async () => {
    const bomb = await docx(1, { "word/padding.xml": "A".repeat(30 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(200 * 1024);
    expect(zipVerdict(bomb)).toBe("too_large");
    await expect(parseDocument(bomb, "docx")).rejects.toMatchObject({ code: "file_too_complex" });
    expect(zipVerdict(await docx(40))).toBe("ok");
  });

  it("stops a parse that runs out of memory without harming the process", async () => {
    const big = await docx(60_000);
    await expect(
      parseDocument(big, "docx", { timeoutMs: 20_000, memoryMb: 16 }),
    ).rejects.toMatchObject({ code: expect.stringMatching(/file_too_complex|unreadable_file/) });
    const parsed = await parseDocument(await docx(5), "docx");
    expect(parsed.text).toContain("Kafka");
  });

  it("kills a parse that overruns its time", async () => {
    await expect(
      parseDocument(await docx(20_000), "docx", { timeoutMs: 1, memoryMb: 128 }),
    ).rejects.toMatchObject({ code: "parse_timeout" });
  });
});
