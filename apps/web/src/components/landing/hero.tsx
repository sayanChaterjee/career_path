"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { SectionLink } from "@/components/fx/smooth-scroll";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { Mark, step } from "@/components/ui/mark";
import { cx } from "@/lib/cx";
import { segments } from "@/lib/marks";
import { EXAMPLES, type ExampleLine } from "./examples";

const TURN_MS = 6000;

export function Hero({ start }: { start: string }) {
  const [shown, setShown] = useState(0);
  const [chosen, setChosen] = useState(false);
  const [held, setHeld] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const inView = useInView(panel, { amount: 0.3 });
  const reduced = useReducedMotion();

  useEffect(() => {
    if (chosen || held || reduced || !inView) return;
    const id = setInterval(() => setShown((s) => (s + 1) % EXAMPLES.length), TURN_MS);
    return () => clearInterval(id);
  }, [chosen, held, reduced, inView]);

  return (
    <section className="mx-auto grid w-full max-w-[76rem] items-end gap-10 px-5 pt-8 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:pt-10">
      <div className="now-rise max-lg:text-center lg:self-center lg:pb-14">
        <h1 className="text-[2.6rem] leading-[1.04] tracking-[-0.025em] sm:text-6xl lg:text-[clamp(3rem,4.7vw,4rem)]">
          Your resume, read like a hiring manager would
        </h1>
        <p className="mt-6 max-w-[30rem] text-lg leading-normal text-muted max-lg:mx-auto sm:text-[1.2rem]">
          CareerPath marks the skills your resume can prove, shows what is missing for the role you
          want, and writes a week-by-week plan to close the gap.
        </p>
        <div className="mt-8 flex flex-wrap gap-3 max-lg:justify-center">
          <ButtonLink href={start}>Get started</ButtonLink>
          <SectionLink section="how" className={buttonStyles({ variant: "secondary" })}>
            See how it works
          </SectionLink>
        </div>
      </div>

      <div
        ref={panel}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        className="min-w-0 overflow-hidden rounded-t-xl bg-field px-3.5 pt-2 sm:px-10 sm:pt-4"
      >
        <div role="group" aria-label="Example resumes" className="mb-3 flex gap-4">
          {EXAMPLES.map((e, i) => (
            <button
              key={e.name}
              type="button"
              aria-pressed={i === shown}
              onClick={() => {
                setChosen(true);
                setShown(i);
              }}
              className={cx(
                "min-h-11 border-b-2 px-1 text-[15px] font-medium text-on-field transition-colors focus-visible:outline-on-field",
                i === shown ? "border-on-field" : "border-transparent hover:border-on-field/30",
              )}
            >
              {e.name}
            </button>
          ))}
        </div>
        <div className="sheet-shadow stack rounded-t-sm bg-raised px-5 pt-6 pb-4 sm:px-9 sm:pt-9">
          {EXAMPLES.map((e, i) => (
            <div key={e.name} data-on={i === shown} aria-hidden={i !== shown}>
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-b border-line pb-4">
                <div className="font-doc">
                  <p className="text-[1.35rem] leading-snug font-semibold">{e.title}</p>
                  <p className="text-muted">{e.place}</p>
                </div>
                <p className="basis-[9.5rem] text-[15px] text-subtle">Skills it proves</p>
              </div>
              <div className="pt-2">
                {e.lines.map((line, n) => (
                  <Line
                    key={line.text}
                    line={line}
                    first={e.lines.slice(0, n).reduce((sum, l) => sum + l.skills.length, 0)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Line({ line, first }: { line: ExampleLine; first: number }) {
  const marks = line.skills.map((s, i) => ({ phrase: s.phrase, mark: first + i }));
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-1 py-2.5">
      <p className="min-w-0 flex-[1_1_15rem] font-doc text-lg leading-[1.55]">
        {segments(line.text, marks).map((s, i) =>
          s.mark === null ? (
            s.text
          ) : (
            <Mark key={i} i={s.mark} on="on-sweep">
              {s.text}
            </Mark>
          ),
        )}
      </p>
      <ul className="basis-[9.5rem] pt-0.5 text-[15px] leading-normal text-muted">
        {line.skills.map((s, i) => (
          <li key={s.name} className="on-note" style={step(first + i)}>
            {s.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
