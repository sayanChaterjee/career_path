import { describe, expect, it } from "vitest";
import {
  GapQuery,
  PlanRequest,
  PlanRevision,
  ResumeStatus,
  ResumeTextInput,
  TERMINAL_STATUSES,
} from "../src/index";

describe("PlanRequest", () => {
  it("fills in the default budget", () => {
    expect(PlanRequest.parse({ target: "backend-developer" })).toEqual({
      target: "backend-developer",
      weeks: 12,
      hoursPerWeek: 8,
    });
  });

  it("accepts only lowercase role slugs", () => {
    for (const target of [
      "Backend",
      "backend developer",
      "../roles",
      "x'; drop table",
      "a".repeat(81),
      "",
    ]) {
      expect(PlanRequest.safeParse({ target }).success, target).toBe(false);
    }
  });

  it("keeps the budget within 2–26 weeks and 2–40 hours", () => {
    expect(PlanRequest.safeParse({ target: "qa", weeks: 1 }).success).toBe(false);
    expect(PlanRequest.safeParse({ target: "qa", weeks: 27 }).success).toBe(false);
    expect(PlanRequest.safeParse({ target: "qa", hoursPerWeek: 41 }).success).toBe(false);
    expect(PlanRequest.safeParse({ target: "qa", weeks: 2.5 }).success).toBe(false);
    expect(PlanRequest.safeParse({ target: "qa", weeks: "12" }).success).toBe(false);
  });
});

describe("PlanRevision", () => {
  it("trims the message and refuses empty or very long ones", () => {
    expect(PlanRevision.parse({ message: "  fewer hours  " }).message).toBe("fewer hours");
    expect(PlanRevision.safeParse({ message: "   " }).success).toBe(false);
    expect(PlanRevision.safeParse({ message: "x".repeat(501) }).success).toBe(false);
  });
});

describe("ResumeTextInput", () => {
  it("needs between 200 and 60,000 characters after trimming", () => {
    expect(ResumeTextInput.safeParse({ text: ` ${"a".repeat(199)} ` }).success).toBe(false);
    expect(ResumeTextInput.safeParse({ text: "a".repeat(200) }).success).toBe(true);
    expect(ResumeTextInput.safeParse({ text: "a".repeat(60_001) }).success).toBe(false);
  });
});

describe("queries and statuses", () => {
  it("bounds the role in a gap query", () => {
    expect(GapQuery.safeParse({ role: "" }).success).toBe(false);
    expect(GapQuery.safeParse({ role: "r".repeat(81) }).success).toBe(false);
  });

  it("treats only succeeded and failed as terminal", () => {
    expect(TERMINAL_STATUSES.every((s) => ResumeStatus.options.includes(s))).toBe(true);
    expect([...TERMINAL_STATUSES].sort()).toEqual(["failed", "succeeded"]);
  });
});
