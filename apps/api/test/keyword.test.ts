import { describe, expect, it } from "vitest";
import {
  buildDictionary,
  scanKeywords,
  type DictionaryRow,
} from "../src/modules/resumes/extraction/keyword";

const row = (
  skillId: number,
  label: string,
  alias: string,
  source = "label",
  confidence = 1,
): DictionaryRow => ({
  skillId,
  label,
  kind: "technology",
  alias,
  source,
  confidence,
});

const dictionary = buildDictionary([
  row(1, "Go", "Go"),
  row(2, "Spring Boot", "Spring Boot"),
  row(3, "Spring Framework", "Spring"),
  row(4, "Node.js", "Node.js"),
  row(4, "Node.js", "nodejs", "wikidata", 0.9),
  row(5, "C++", "C++"),
  row(6, "continuous integration", "CI/CD", "manual"),
  row(7, "software build", "building", "wikidata", 0.9),
  row(8, "European Article Number", "JAN", "wikidata", 0.9),
  row(9, "email", "email"),
  row(10, "scrum", "scrum"),
  row(11, "Amazon Web Services", "Amazon Web Services"),
  row(11, "Amazon Web Services", "AWS", "survey", 0.85),
]);

const labels = (text: string) =>
  scanKeywords(text, dictionary)
    .map((h) => h.label)
    .sort();

describe("scanKeywords", () => {
  it("finds technologies, preferring the longest alias", () => {
    expect(labels("Built services with Spring Boot and Node.js on AWS.")).toEqual(
      ["Amazon Web Services", "Node.js", "Spring Boot"].sort(),
    );
  });

  it("matches symbols and slashes", () => {
    expect(labels("Wrote C++ tools and CI/CD pipelines")).toEqual([
      "C++",
      "continuous integration",
    ]);
  });

  it("needs the exact case for common words and short acronyms", () => {
    expect(labels("We go to Go meetups. Jan 2020: joined.")).toEqual(["Go"]);
    expect(labels("Spring 2020 internship")).toEqual(["Spring Framework"]);
    expect(labels("in spring we shipped")).toEqual([]);
  });

  it("skips generic lowercase aliases unless they are curated labels", () => {
    expect(labels("building scalable things in a Scrum team")).toEqual(["scrum"]);
  });

  it("ignores redaction placeholders and generic curated words", () => {
    expect(labels("Contact: [email] | [phone]. Email me.")).toEqual([]);
  });

  it("does not join tokens across line breaks", () => {
    expect(labels("Spring\nBoot camp")).toEqual(["Spring Framework"]);
  });

  it("returns the line as evidence with the original offset", () => {
    const text = "SKILLS\nGo, Node.js\nEXPERIENCE";
    const hit = scanKeywords(text, dictionary).find((h) => h.label === "Node.js")!;
    expect(hit.evidence).toBe("Go, Node.js");
    expect(text.slice(hit.start, hit.start + 7)).toBe("Node.js");
  });
});

describe("plain English words", () => {
  const plain = new Set(["requests", "payment", "monitor", "react"]);
  const dict = buildDictionary(
    [
      row(1, "REQUESTS", "REQUESTS"),
      row(2, "payment", "payment"),
      row(3, "Monitor", "Monitor"),
      row(4, "React", "React"),
      row(5, "Apache Kafka", "Kafka"),
    ],
    plain,
  );
  const found = (text: string) =>
    scanKeywords(text, dict)
      .map((h) => h.label)
      .sort();

  it("drops lowercase-only aliases and matches the rest only in their own case", () => {
    expect(found("Served 2M requests per day and payment events through Kafka")).toEqual([
      "Apache Kafka",
    ]);
    expect(found("Wrapped the REQUESTS client")).toEqual(["REQUESTS"]);
  });

  it("ignores a capitalised plain word that opens a sentence but keeps list items", () => {
    expect(found("- Monitor services and alerts\nReact applications were rebuilt.")).toEqual([]);
    expect(found("Skills: React, Kafka\nReact Native apps")).toEqual(["Apache Kafka", "React"]);
    expect(found("Built dashboards in React and a Monitor plugin")).toEqual(["Monitor", "React"]);
  });

  it("skips a common word that is part of a name or title", () => {
    const names = buildDictionary(
      [
        row(30, "Atom", "Editor", "wikidata", 0.9),
        row(31, "Relay", "Relay"),
        row(32, "Adobe Illustrator", "AI", "wikidata", 0.9),
        row(33, "React", "React"),
      ],
      new Set(["editor", "relay"]),
    );
    const hits = (text: string) =>
      scanKeywords(text, names)
        .map((h) => h.label)
        .sort();
    expect(hits("Browser Editor | Next.js\nCode Relay 3.0 winner\nAI Career Engine")).toEqual([]);
    expect(hits("Built a Relay client and the React app")).toEqual(["React", "Relay"]);
  });
});

describe("plain words and concepts", () => {
  const plain = buildDictionary([
    row(40, "cache", "cache"),
    row(41, "patch", "bug-fix", "wikidata", 0.9),
    { ...row(42, "business analytics", "business analytics"), kind: "knowledge" },
    row(43, "Amazon API Gateway", "API Gateway", "stackoverflow", 0.85),
  ]);
  const hits = (text: string) =>
    scanKeywords(text, plain)
      .map((h) => `${h.label}@${h.section}`)
      .sort();

  it("counts everyday words only in a skills list", () => {
    expect(hits("Projects\nAdded a session cache and a bug-fix")).toEqual([]);
    expect(hits("Technical Skills\nRedis, cache design")).toEqual(["cache@skills"]);
  });

  it("does not read a title-case name as a concept", () => {
    expect(hits("Achievements\nPaper at Communications and Business Analytics")).toEqual([]);
    expect(hits("Experience\nBuilt business analytics dashboards")).toEqual([
      "business analytics@experience",
    ]);
  });

  it("needs the exact spelling for a product's short name", () => {
    expect(hits("Projects\nWrote an API gateway in Go")).toEqual([]);
    expect(hits("Projects\nRouted calls through API Gateway")).toEqual([
      "Amazon API Gateway@projects",
    ]);
  });
});
