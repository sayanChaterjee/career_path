import { InView } from "@/components/fx/in-view";
import { WIDTH } from "@/components/layout/shell";
import { step } from "@/components/ui/mark";
import { AnimatedNumber } from "@/components/ui/number";
import { cx } from "@/lib/cx";

const RESULTS = [
  ["24 of 24", "Test plans that passed every check, over three runs on the main planning model"],
  ["19,261", "Skills in the merged taxonomy, with 113,364 aliases"],
  ["5.2 ms", "To rank career routes, at the 95th percentile"],
] as const;

export function Results() {
  return (
    <section id="results" className={cx(WIDTH, "scroll-mt-16 pt-14 sm:pt-[4.5rem]")}>
      <InView className="grid items-end gap-x-16 gap-y-10 border-t border-line pt-10 sm:pt-14 lg:grid-cols-2">
        <div className="max-sm:text-center">
          <h2 className="text-[1.7rem] leading-tight">Measured on a set of test resumes</h2>
          <p className="mt-6 text-[clamp(5.2rem,11vw,9rem)] leading-[0.95] font-medium tracking-[-0.045em] tabular-nums">
            <AnimatedNumber value={93.7} digits={1} suffix="%" />
          </p>
          <p className="mt-3 text-muted">Skill extraction F1 score, on 8 resumes</p>
        </div>
        <dl>
          {RESULTS.map(([value, label], i) => (
            <div
              key={value}
              className="in-rise flex items-baseline gap-6 border-t border-line py-[1.1rem]"
              style={step(i)}
            >
              <dt className="w-28 shrink-0 text-[1.6rem] leading-tight">{value}</dt>
              <dd className="text-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </InView>
    </section>
  );
}
