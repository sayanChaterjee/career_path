"use client";

import { ArrowRight, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { FadeIn, TextReveal } from "@/components/fx/reveal";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import { EXAMPLES } from "./examples";
import { ScreenWall } from "./screen-wall";
import { useTimeline } from "./timeline";

const TYPE_MS = 22;
const HOLD_MS = 2800;

function highlight(line: string, shown: number, marks: string[]) {
  const ranges = marks
    .map((mark) => {
      const start = line.indexOf(mark);
      return start < 0 ? null : ([start, start + mark.length] as const);
    })
    .filter((r): r is readonly [number, number] => r !== null)
    .sort((a, b) => a[0] - b[0]);
  const out: ReactNode[] = [];
  let i = 0;
  for (const [start, end] of ranges) {
    if (start < i) continue;
    out.push(line.slice(i, Math.min(start, shown)));
    if (start < shown)
      out.push(
        <mark
          key={start}
          className="rounded-[4px] bg-brand/15 px-0.5 text-fg decoration-brand/60 underline-offset-4 transition-colors"
        >
          {line.slice(start, Math.min(end, shown))}
        </mark>,
      );
    i = end;
    if (start >= shown) break;
  }
  if (i < shown) out.push(line.slice(i, shown));
  return out;
}

export function Hero({ start }: { start: string }) {
  const [index, setIndex] = useState(0);
  const example = EXAMPLES[index]!;
  const typing = example.line.length * TYPE_MS;
  const duration = typing + 400 + example.skills.length * 180;
  const { ref, elapsed, replay, finished } = useTimeline(duration, index);
  const [paused, setPaused] = useState(false);
  const shown = Math.min(example.line.length, Math.floor(elapsed / TYPE_MS));
  const found = Math.max(0, Math.floor((elapsed - typing - 200) / 180) + 1);
  const marks = example.skills.map((s) => s.evidence);

  const show = useCallback(
    (next: (i: number) => number) => {
      setIndex((i) => (next(i) + EXAMPLES.length) % EXAMPLES.length);
      replay();
    },
    [replay],
  );
  const go = (step: number) => show((i) => i + step);

  useEffect(() => {
    if (!finished || paused) return;
    const id = setTimeout(() => show((i) => i + 1), HOLD_MS);
    return () => clearTimeout(id);
  }, [finished, paused, show]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  };

  const footer = (
    <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2.5">
      <div className="flex items-center gap-1">
        <IconButton label="Previous example" onClick={() => go(-1)}>
          <ChevronLeft />
        </IconButton>
        <div className="flex items-center gap-1.5 px-1">
          {EXAMPLES.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Example ${i + 1}`}
              aria-current={i === index}
              onClick={() => show(() => i)}
              className={cx(
                "relative h-1.5 overflow-hidden rounded-full bg-track transition-[width] duration-500",
                i === index ? "w-8" : "w-1.5 hover:bg-subtle",
              )}
            >
              {i === index && (
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-fg"
                  style={{ width: `${Math.min(100, (elapsed / duration) * 100)}%` }}
                />
              )}
            </button>
          ))}
        </div>
        <IconButton label="Next example" onClick={() => go(1)}>
          <ChevronRight />
        </IconButton>
      </div>
      <span className="hidden items-center gap-1.5 text-xs text-subtle sm:flex">
        <kbd className="rounded border border-line bg-wash px-1.5 font-sans">←</kbd>
        <kbd className="rounded border border-line bg-wash px-1.5 font-sans">→</kbd>
        or wait for the next
      </span>
      <ButtonLink href={start} size="sm" className="shrink-0">
        <span className="sm:hidden">Try yours</span>
        <span className="max-sm:hidden">Try with your resume</span>
        <ArrowRight />
      </ButtonLink>
    </div>
  );
  return (
    <section className="relative isolate px-5 pt-16 pb-10 text-center sm:px-8 sm:pt-24">
      <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
        <ScreenWall className="opacity-45 blur-[1.5px] dark:opacity-35" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_50%_at_50%_38%,var(--ink)_25%,transparent_80%)]" />
        <div className="absolute inset-x-0 bottom-0 h-48 bg-linear-to-t from-ink to-transparent" />
        <div className="absolute inset-x-0 top-0 h-24 bg-linear-to-b from-ink to-transparent" />
        <div className="bg-dots fade-mask absolute inset-0" />
        <div className="absolute top-[-10%] left-1/2 h-[34rem] w-[60rem] -translate-x-[70%] rounded-full bg-(--glow-1) blur-3xl" />
        <div className="absolute top-[5%] left-1/2 h-[28rem] w-[44rem] -translate-x-[5%] rounded-full bg-(--glow-2) blur-3xl" />
      </div>
      <FloatingCards />
      <FadeIn>
        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-raised px-3 py-1 text-xs text-muted">
          <span className="size-1.5 rounded-full bg-good-dot" />
          Skills, gaps and plans, measured
        </span>
      </FadeIn>
      <TextReveal
        text="Your resume, read like a hiring manager would."
        className="mx-auto mt-6 max-w-4xl text-[2.7rem] leading-[1.02] font-bold tracking-[-0.025em] text-balance sm:text-6xl lg:text-[4.4rem]"
        delay={0.05}
      />
      <FadeIn delay={0.35}>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
          CareerPath finds the skills your resume can prove, measures the gap to the role you want,
          and writes a week-by-week plan to close it.
        </p>
      </FadeIn>

      <FadeIn delay={0.5} className="mx-auto mt-12 max-w-3xl text-left">
        <div className="relative">
          <div aria-hidden inert className="invisible rounded-[22px] border border-line-strong p-2">
            <div className="rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2 text-xs">
                <FileText className="size-3.5" />
                resume.pdf · experience
              </div>
              <div className="mt-3 grid text-lg leading-relaxed sm:text-xl">
                {EXAMPLES.map((e) => (
                  <p key={e.line} className="[grid-area:1/1]">
                    {highlight(
                      e.line,
                      e.line.length,
                      e.skills.map((s) => s.evidence),
                    )}
                  </p>
                ))}
              </div>
            </div>
            <div className="grid px-4 pt-4 pb-3">
              {EXAMPLES.map((e) => (
                <div key={e.line} className="flex flex-wrap gap-2 [grid-area:1/1]">
                  {e.skills.map((s) => (
                    <SkillChip key={s.name} kind={s.kind} name={s.name} />
                  ))}
                </div>
              ))}
            </div>
            {footer}
          </div>
          <div className="absolute inset-x-0 top-0">
            <div
              ref={ref}
              tabIndex={0}
              onKeyDown={onKey}
              onPointerEnter={() => setPaused(true)}
              onPointerLeave={() => setPaused(false)}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              aria-label="Example: a resume line and the skills found in it. Use the arrow keys for another example."
              className="rounded-[22px] border border-line-strong bg-raised p-2 shadow-(--shadow-card) outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <AutoHeight>
                <div className="rounded-2xl bg-wash p-5 sm:p-6">
                  <div className="flex items-center gap-2 text-xs text-subtle">
                    <FileText className="size-3.5" aria-hidden />
                    resume.pdf · experience
                  </div>
                  <div className="mt-3 grid text-lg leading-relaxed text-muted sm:text-xl">
                    <p aria-hidden className="invisible [grid-area:1/1]">
                      {highlight(example.line, example.line.length, marks)}
                    </p>
                    <p className="[grid-area:1/1]">
                      {highlight(example.line, shown, marks)}
                      {shown < example.line.length && (
                        <span className="ml-0.5 inline-block h-5 w-[2px] translate-y-1 animate-pulse bg-fg" />
                      )}
                    </p>
                  </div>
                </div>
                <div className="grid px-4 pt-4 pb-3">
                  <div aria-hidden className="invisible flex flex-wrap gap-2 [grid-area:1/1]">
                    {example.skills.map((s) => (
                      <SkillChip key={s.name} kind={s.kind} name={s.name} />
                    ))}
                  </div>
                  <div className="flex flex-wrap content-start items-start gap-2 [grid-area:1/1]">
                    <AnimatePresence>
                      {example.skills.slice(0, found).map((s) => (
                        <m.span
                          key={`${index}-${s.name}`}
                          initial={{ opacity: 0, y: 8, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, transition: { duration: 0.15 } }}
                          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                        >
                          <SkillChip kind={s.kind} name={s.name} />
                        </m.span>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              </AutoHeight>
              {footer}
            </div>
          </div>
        </div>
      </FadeIn>
    </section>
  );
}

function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className="overflow-hidden motion-safe:transition-[height] motion-safe:duration-500 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]"
      style={height === null ? undefined : { height }}
    >
      <div ref={inner}>{children}</div>
    </div>
  );
}

function SkillChip({ kind, name }: { kind: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-raised py-1 pr-3 pl-1.5 text-sm">
      <span
        className={cx(
          "rounded-full px-1.5 py-px text-[10px] font-medium tracking-wide uppercase",
          kind === "practice" ? "bg-warn/10 text-warn" : "bg-brand/10 text-accent-fg",
        )}
      >
        {kind}
      </span>
      {name}
    </span>
  );
}

function FloatingCards() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-[29rem] -z-10 hidden xl:block"
    >
      <div className="float absolute left-[max(1.5rem,calc(50%-38.5rem))] w-56 rotate-[-4deg] rounded-2xl border border-line bg-raised/90 p-4 text-left shadow-(--shadow-card) backdrop-blur">
        <p className="text-[10px] font-medium tracking-[0.14em] text-subtle uppercase">Readiness</p>
        <p className="mt-1 text-3xl font-bold tabular-nums">68%</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-track">
          <div className="h-full w-[68%] rounded-full bg-linear-to-r from-brand to-brand-2" />
        </div>
        <p className="mt-2 text-xs text-muted">Backend → Cloud engineer</p>
      </div>
      <div className="float absolute top-52 left-[max(2rem,calc(50%-37rem))] w-48 rotate-[3deg] rounded-2xl border border-line bg-raised/90 p-3.5 text-left shadow-(--shadow-card) backdrop-blur [animation-delay:-3s]">
        <p className="flex items-center gap-1.5 text-xs font-medium">
          <span className="size-1.5 rounded-full bg-good-dot" /> Kubernetes
        </p>
        <p className="mt-1 font-mono text-[10px] text-subtle">“services on Kubernetes”</p>
      </div>
      <div className="float absolute right-[max(1.5rem,calc(50%-38.5rem))] w-60 rotate-[4deg] rounded-2xl border border-line bg-raised/90 p-4 text-left shadow-(--shadow-card) backdrop-blur [animation-delay:-1.5s]">
        <p className="text-[10px] font-medium tracking-[0.14em] text-subtle uppercase">
          Week 3 · 8 h
        </p>
        <p className="mt-1 text-sm font-bold">Cloud networking</p>
        <p className="mt-1 text-xs text-muted">VPCs, subnets and security groups</p>
      </div>
      <div className="float absolute top-48 right-[max(2rem,calc(50%-37rem))] w-44 rotate-[-3deg] rounded-2xl bg-inverse p-3.5 text-left text-inverse-fg shadow-(--shadow-card) [animation-delay:-4.5s]">
        <p className="text-xs opacity-70">Next move</p>
        <p className="mt-0.5 text-sm font-bold">Platform engineer</p>
        <p className="mt-1 text-[10px] opacity-70">strength 51%</p>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-wash-strong hover:text-fg [&>svg]:size-4"
    >
      {children}
    </button>
  );
}
