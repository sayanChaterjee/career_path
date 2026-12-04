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
