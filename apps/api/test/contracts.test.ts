import { describe, expect, it } from "vitest";
import {
  PlanMode,
  PlanStatus,
  ResumeStatus,
  RoleFamily,
  TransitionSource,
} from "@careerpath/contracts";
import { schema } from "@careerpath/db";

describe("contracts match the database enums", () => {
  it.each([
    ["plan_status", PlanStatus.options, schema.planStatus.enumValues],
    ["plan_mode", PlanMode.options, schema.planMode.enumValues],
    ["resume_status", ResumeStatus.options, schema.resumeStatus.enumValues],
    ["role_family", RoleFamily.options, schema.roleFamily.enumValues],
  ])("%s", (_name, contract, database) => {
    expect([...contract].sort()).toEqual([...database].sort());
  });

  it("every transition source in the data pipeline is in the contract", () => {
    expect([...TransitionSource.options].sort()).toEqual(
      ["esco_broader", "manual", "onet_related", "shared_occupation"].sort(),
    );
  });
});
