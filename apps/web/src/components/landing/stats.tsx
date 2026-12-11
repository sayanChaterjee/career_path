import { FadeIn } from "@/components/fx/reveal";

const STATS = [
  { value: "91.9%", label: "skill extraction F1 on the eval resumes" },
  { value: "19,335", label: "skills in the merged taxonomy" },
  { value: "8 / 8", label: "plans valid with the agent and its checker" },
  { value: "6.3 ms", label: "p95 to rank career paths" },
];

export function Stats() {
  return (
    <section id="results" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 sm:px-8">
      <FadeIn>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="bg-ink p-6 sm:p-8">
              <dt className="sr-only">{s.label}</dt>
              <dd className="text-3xl font-semibold tracking-[-0.03em] tabular-nums sm:text-4xl">
                {s.value}
              </dd>
              <dd className="mt-2 text-sm leading-snug text-muted">{s.label}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-subtle">
          Measured by the project’s own evaluation scripts on small, fictional test sets; read them
          as evidence for the design, not as benchmarks.
        </p>
      </FadeIn>
    </section>
  );
}
