import type { ReactNode } from "react";
import { InView } from "@/components/fx/in-view";
import { WIDTH } from "@/components/layout/shell";
import { Mark, step } from "@/components/ui/mark";
import { AnimatedNumber } from "@/components/ui/number";
import { cx } from "@/lib/cx";
import { PlanExample } from "./plan-example";

export function How() {
  return (
    <section id="how" className={cx(WIDTH, "scroll-mt-16 pt-[4.5rem] sm:pt-28")}>
      <h2 className="mb-8 max-w-[18ch] text-[2.1rem] leading-[1.1] tracking-[-0.02em] max-sm:mx-auto max-sm:text-center sm:mb-12 sm:text-5xl">
        From a PDF to a plan you can start on Monday
      </h2>
      <Step
        title="Every skill comes with its proof"
        body="Each skill is tied to the words in your resume that show it. Nothing is listed without a line behind it."
      >
        <p className="font-doc text-[1.4rem] leading-normal sm:text-[1.85rem]">
          Built <Mark>Spring Boot</Mark> services on <Mark i={1}>PostgreSQL</Mark> and shipped them
          to <Mark i={2}>AWS</Mark> with <Mark i={3}>Docker</Mark> and{" "}
          <Mark i={4}>GitHub Actions</Mark>.
        </p>
      </Step>
      <Step
        title="The gap, skill by skill"
        body="A full mark is a skill you have. A half mark is close to one you know and counts for half. A dashed line is still to learn."
      >
        <GapExample />
      </Step>
      <Step
        title="A plan that fits your week"
        body="Choose the weeks and hours. A checker rejects any skill that is not in your gap, and makes sure each one gets enough time."
      >
        <PlanExample />
      </Step>
    </section>
  );
}

function Step({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <InView className="grid gap-x-16 gap-y-6 border-t border-line py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)]">
      <div className="max-sm:text-center">
        <h3 className="text-[1.7rem] leading-tight tracking-[-0.01em]">{title}</h3>
        <p className="mt-3 max-w-[26rem] text-muted max-sm:mx-auto">{body}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </InView>
  );
}

const LEARN = ["Amazon Web Services", "Identity and access management", "Cloud networking"];

function GapExample() {
  const row = "in-rise flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-line py-3";
  return (
    <>
      <p className="text-muted">Backend developer to cloud engineer</p>
      <p className="text-[4.5rem] leading-[1.1] font-medium tracking-[-0.03em]">
        <AnimatedNumber value={68} suffix="%" />{" "}
        <span className="text-xl tracking-normal text-muted">ready</span>
      </p>
      <ul className="mt-4 border-t border-line text-[17px] [&>li>span:last-child]:text-[15px] [&>li>span:last-child]:text-subtle">
        <li className={row}>
          <span>
            <Mark>Linux, Docker, Kubernetes, Terraform, Python</Mark>
          </span>
          <span>On your resume</span>
        </li>
        <li className={row} style={step(1)}>
          <span>
            <span className="marked-half in-sweep">GitLab CI</span>
          </span>
          <span>Close: you know GitHub Actions</span>
        </li>
        {LEARN.map((name, i) => (
          <li key={name} className={row} style={step(i + 2)}>
            <span>
              <span className="marked-none">{name}</span>
            </span>
            <span>To learn</span>
          </li>
        ))}
      </ul>
    </>
  );
}
