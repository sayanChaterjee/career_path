import { describe, expect, it } from "vitest";
import { baseLabel, nameVariants, normalizeAlias, splitMulti } from "../src/lib/normalize";
import { noisyOr } from "../src/lib/scoring";

describe("normalizeAlias", () => {
  it("lowercases, trims and collapses whitespace", () => {
    expect(normalizeAlias("  Node.JS \t Runtime ")).toBe("node.js runtime");
  });

  it("keeps symbols that carry meaning", () => {
    expect(normalizeAlias("C#")).toBe("c#");
    expect(normalizeAlias("C++")).toBe("c++");
  });
});

describe("baseLabel", () => {
  it("drops ESCO qualifiers", () => {
    expect(baseLabel("Python (computer programming)")).toBe("python");
  });
});

describe("nameVariants", () => {
  it("tries the full name first, then simpler forms", () => {
    const v = nameVariants("Amazon Web Services (AWS)");
    expect(v[0]).toBe("amazon web services (aws)");
    expect(v).toContain("amazon web services");
    expect(v).toContain("aws");
  });

  it("splits combined survey answers", () => {
    expect(nameVariants("Docker / Docker Compose")).toEqual(
      expect.arrayContaining(["docker / docker compose", "docker", "docker compose"]),
    );
  });

  it("extracts acronyms from O*NET product names", () => {
    expect(nameVariants("Amazon Elastic Compute Cloud EC2")).toContain("ec2");
  });

  it("strips trailing 'software'", () => {
    expect(nameVariants("Ansible software")).toContain("ansible");
  });
});

describe("splitMulti", () => {
  it("splits ESCO newline lists and drops NA", () => {
    expect(splitMulti("a\nb\r\nNA\n")).toEqual(["a", "b"]);
  });
});

describe("noisyOr", () => {
  it("combines independent evidence without exceeding 1", () => {
    expect(noisyOr([0.5, 0.5])).toBe(0.75);
    expect(noisyOr([1, 0.3])).toBe(1);
    expect(noisyOr([])).toBe(0);
  });
});
