"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { step } from "@/components/ui/mark";
import { cx } from "@/lib/cx";

type Block = { weeks: number; skill: string; work: string };

const PLANS: Record<6 | 8, Block[]> = {
  8: [
    { weeks: 2, skill: "Amazon Web Services", work: "Core services, then deploy your API on ECS" },
    {
      weeks: 2,
      skill: "Identity and access management",
      work: "Least-privilege roles, then audit and rotate keys",
    },
    { weeks: 2, skill: "Cloud networking", work: "VPCs and subnets, then private services" },
    { weeks: 1, skill: "GitLab CI", work: "Port your GitHub Actions pipeline" },
    { weeks: 1, skill: "Capstone", work: "Terraform the whole stack" },
  ],
  6: [
    { weeks: 1, skill: "Amazon Web Services", work: "Deploy your API on ECS" },
    { weeks: 1, skill: "Identity and access management", work: "Least-privilege roles" },
    { weeks: 2, skill: "Cloud networking", work: "VPCs and subnets, then private services" },
    { weeks: 1, skill: "GitLab CI", work: "Port your GitHub Actions pipeline" },
    { weeks: 1, skill: "Capstone", work: "Terraform the whole stack" },
  ],
};

export function PlanExample() {
  const [length, setLength] = useState<6 | 8>(8);
  return (
    <>
      <div className="stack">
        <Weeks blocks={PLANS[8]} on={length === 8} />
        <Weeks blocks={PLANS[6]} on={length === 6} />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:justify-center">
        <span className="text-subtle">Then ask for a change</span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="max-sm:whitespace-normal"
          onClick={() => setLength(length === 8 ? 6 : 8)}
        >
          {length === 8 ? "Make it 6 weeks, I start the new job in March" : "Go back to 8 weeks"}
        </Button>
      </div>
    </>
  );
}

function Weeks({ blocks, on }: { blocks: Block[]; on: boolean }) {
  return (
    <div data-on={on} aria-hidden={!on}>
      <div aria-hidden className="mb-2 grid grid-cols-8 gap-1">
        {blocks.map((b, i) => (
          <span
            key={b.skill}
            className={cx("on-rise h-3 rounded-xs", i < 4 ? "bg-fg" : "bg-subtle")}
            style={{ ...step(i), gridColumn: `span ${b.weeks}` }}
          />
        ))}
      </div>
      <ol>
        {blocks.map((b, i) => {
          const first = blocks.slice(0, i).reduce((sum, p) => sum + p.weeks, 1);
          return (
            <li
              key={b.skill}
              className="on-rise flex gap-4 border-b border-line py-3"
              style={step(i)}
            >
              <span className="w-24 shrink-0 whitespace-nowrap text-subtle tabular-nums sm:w-[7.5rem]">
                {b.weeks > 1 ? `Weeks ${first} to ${first + b.weeks - 1}` : `Week ${first}`}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{b.skill}</span>
                <span className="block text-muted">{b.work}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
