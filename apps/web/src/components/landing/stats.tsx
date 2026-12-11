import { FadeIn } from "@/components/fx/reveal";

const STATS = [
  { value: "91.9%", label: "skill extraction F1 on the eval resumes" },
  { value: "19,335", label: "skills in the merged taxonomy" },
  { value: "8 / 8", label: "plans valid with the agent and its checker" },
  { value: "6.3 ms", label: "p95 to rank career paths" },
];

export function Stats() {
  return (
    <section id="results" className="relative scroll-mt-20 py-20">
      <div aria-hidden className="bg-grid-lines fade-mask-y absolute inset-0 -z-10" />
      <div
        aria-hidden
        className="absolute inset-x-0 top-1/2 -z-10 mx-auto h-64 max-w-4xl -translate-y-1/2 rounded-full bg-(--glow-1) blur-3xl"
      />
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <FadeIn>
          <p className="text-center text-xs font-medium tracking-[0.16em] text-subtle uppercase">
            Measured, not claimed
          </p>
          <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-(--shadow-card) lg:grid-cols-4">
            {STATS.map((s) => (
              <div key={s.label} className="bg-raised p-6 sm:p-8">
                <dt className="sr-only">{s.label}</dt>
                <dd className="bg-linear-to-br from-fg to-muted bg-clip-text text-4xl font-bold tracking-[-0.02em] text-transparent tabular-nums sm:text-5xl">
                  {s.value}
                </dd>
                <dd className="mt-3 text-sm leading-snug text-muted">{s.label}</dd>
              </div>
            ))}
          </dl>
        </FadeIn>
      </div>
    </section>
  );
}
