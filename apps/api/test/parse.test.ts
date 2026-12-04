import { describe, expect, it } from "vitest";
import { parseDocument, sniffType } from "../src/modules/resumes/extraction/parse";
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
