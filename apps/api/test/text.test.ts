import { describe, expect, it } from "vitest";
import {
  cleanText,
  detectName,
  fold,
  locateEvidence,
  mentionsName,
  redactPii,
} from "../src/modules/resumes/extraction/text";

describe("cleanText", () => {
  it("normalises whitespace, joins hyphenated line breaks and strips control characters", () => {
    const { text } = cleanText(
      "Built  micro-\nservices\r\n\r\n\r\n\r\nwith\u0000 Go\u00a0and\u200b SQL",
    );
    expect(text).toBe("Built microservices\n\nwith Go and SQL");
  });

  it("truncates very long input and says so", () => {
    const { text, truncated } = cleanText("a".repeat(50_000));
    expect(truncated).toBe(true);
    expect(text.length).toBe(40_000);
  });
});

describe("redactPii", () => {
  it("removes profile links written without a scheme", () => {
    const { text } = redactPii(
      "leetcode.com/u/someone | me.github.io/site | codeforces.com/profile/x | Next.js/React | Socket.io",
    );
    expect(text).toBe("[link] | [link] | [link] | Next.js/React | Socket.io");
  });

  it("removes emails, links and phone numbers", () => {
    const { text, redactions } = redactPii(
      "Jane | jane.doe@mail.com | +91 98765 43210 | linkedin.com/in/jane | https://jane.dev | (555) 123-4567",
    );
    expect(text).toBe("Jane | [email] | [phone] | [link] | [link] | [phone]");
    expect(redactions).toBe(5);
  });

  it("removes the name on the first line wherever it appears, keeping employers", () => {
    const { text, redactions } = redactPii(
      "Priya Raman | Backend Engineer\nBackend Engineer, Infosys\nPRIYA RAMAN led the Kafka migration\nRaman effect sensors",
    );
    expect(text).toBe(
      "[name] | Backend Engineer\nBackend Engineer, Infosys\n[name] led the Kafka migration\nRaman effect sensors",
    );
    expect(redactions).toBe(2);
  });

  it("keeps the email that holds the name as an email, not a half-redacted one", () => {
    expect(redactPii("Jane Doe\njane.doe@mail.com").text).toBe("[name]\n[email]");
  });

  it("keeps dates, year ranges and metrics that look numeric", () => {
    const input =
      "2019 - 2021, 2019-2021, 01/2019 – 03/2021, handled 2,000,000 requests, Java 17, ISO 27001";
    expect(redactPii(input).text).toBe(input);
  });
});

describe("locateEvidence", () => {
  const original =
    "SKILLS\nLanguages: TypeScript, Go\n- Designed a ledger service in Go on PostgreSQL.";
  const source = fold(original);

  it("finds a verbatim quote and returns its offset in the original text", () => {
    const match = locateEvidence(source, original, "ledger service in Go on PostgreSQL");
    expect(match).not.toBeNull();
    expect(original.slice(match!.start)).toMatch(/^ledger service in Go on PostgreSQL/);
  });

  it("tolerates case, punctuation and bullet differences", () => {
    expect(locateEvidence(source, original, "designed a LEDGER service — in go")).not.toBeNull();
    expect(locateEvidence(source, original, "Languages: TypeScript, Go")).not.toBeNull();
  });

  it("accepts an elided quote when the parts appear in order and close together", () => {
    expect(
      locateEvidence(source, original, "Designed a ledger service ... on PostgreSQL"),
    ).not.toBeNull();
    expect(locateEvidence(source, original, "on PostgreSQL ... Designed a ledger")).toBeNull();
  });

  it("rejects quotes that are not in the resume", () => {
    expect(locateEvidence(source, original, "Led a team of 10 Kubernetes engineers")).toBeNull();
    expect(locateEvidence(source, original, "Post")).toBeNull();
  });
});

describe("mentionsName", () => {
  it("matches whole words only", () => {
    expect(mentionsName("Built APIs in Go and C++", ["Go"])).toBe(true);
    expect(mentionsName("Built APIs in Go and C++", ["C++"])).toBe(true);
    expect(mentionsName("Good governance", ["Go"])).toBe(false);
  });
});

describe("detectName", () => {
  it("finds a name on the first line, before a separator", () => {
    expect(detectName("\nAnanya K. Iyer - Data Analyst\nSkills")).toBe("Ananya K. Iyer");
    expect(detectName("SAYAN DAS\nKolkata")).toBe("SAYAN DAS");
    expect(detectName("Seán O'Brien • Dublin")).toBe("Seán O'Brien");
  });

  it("ignores headings, job titles and skill phrases on the first line", () => {
    expect(detectName("Curriculum Vitae\nJane Doe")).toBeNull();
    expect(detectName("Senior Software Engineer\n")).toBeNull();
    expect(detectName("Machine Learning\n")).toBeNull();
    expect(detectName("Resume\n")).toBeNull();
    expect(detectName("Built APIs in Go and Python for payments\n")).toBeNull();
  });
});
