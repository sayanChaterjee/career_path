import { CalendarCheck2, Fingerprint, GitFork, Target } from "lucide-react";
import type { ReactNode } from "react";
import { FadeIn } from "@/components/fx/reveal";
import { cx } from "@/lib/cx";

const FEATURES: {
  icon: ReactNode;
  title: string;
  body: string;
  className: string;
  art: ReactNode;
}[] = [
  {
    icon: <Fingerprint />,
    title: "Skills with proof",
    body: "Every skill is tied to the line of your resume that shows it, matched to a skills database built from ESCO, O*NET, Wikidata and Stack Overflow.",
    className: "sm:col-span-2",
    art: <ChipsArt />,
  },
  {
    icon: <Target />,
    title: "The real gap",
    body: "Alternatives count: one database or one backend language is enough.",
    className: "",
    art: <RingArt />,
  },
  {
    icon: <GitFork />,
    title: "Routes people take",
    body: "Career moves ranked by how often people actually make them.",
    className: "",
    art: <RouteArt />,
  },
  {
    icon: <CalendarCheck2 />,
    title: "A plan that fits",
    body: "An AI planner writes it week by week; a checker rejects anything outside your gap or your time budget.",
    className: "sm:col-span-2",
    art: <WeeksArt />,
  },
];

export function Features() {
  return (
    <section className="mt-28">
      <FadeIn>
        <p className="text-center text-xs font-medium tracking-[0.2em] text-brand uppercase">
          How it works
        </p>
        <h2 className="mx-auto mt-3 max-w-xl text-center text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          From a resume to a plan you can start on Monday
        </h2>
      </FadeIn>
      <div className="mt-12 grid gap-4 sm:grid-cols-3">
        {FEATURES.map((f, i) => (
          <FadeIn key={f.title} delay={i * 0.08} className={f.className}>
            <div className="group relative h-full overflow-hidden rounded-2xl border border-line bg-raised/80 p-6 transition-colors duration-500 hover:border-line-strong">
              <div
                aria-hidden
                className="absolute inset-x-0 -top-px h-px bg-linear-to-r from-transparent via-brand/0 to-transparent transition-colors duration-500 group-hover:via-brand/70"
              />
              <div className="mb-6 h-28">{f.art}</div>
              <span className="flex size-9 items-center justify-center rounded-xl border border-line-strong bg-elevated text-brand [&>svg]:size-4">
                {f.icon}
              </span>
              <h3 className="mt-4 font-medium">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
            </div>
          </FadeIn>
        ))}
      </div>
    </section>
  );
}

function ChipsArt() {
  const chips = ["TypeScript", "PostgreSQL", "Docker", "Kafka", "React", "AWS", "Redis", "gRPC"];
  return (
    <div className="flex h-full flex-wrap content-center gap-2 [mask-image:linear-gradient(90deg,#000_60%,transparent)]">
      {chips.map((c, i) => (
        <span
          key={c}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-transform duration-500 group-hover:-translate-y-0.5",
            i % 3 === 0
              ? "border-brand/40 bg-brand/10 text-violet-200"
              : "border-line-strong bg-white/[0.03] text-muted",
          )}
          style={{ transitionDelay: `${i * 30}ms` }}
        >
          <span
            className={cx("size-1.5 rounded-full", i % 4 === 3 ? "bg-amber-400" : "bg-emerald-400")}
          />
          {c}
        </span>
      ))}
    </div>
  );
}

function RingArt() {
  return (
    <svg viewBox="0 0 120 120" className="mx-auto h-full">
      <defs>
        <linearGradient id="ring-art" x1="0" x2="1">
          <stop offset="0" stopColor="#8b7cff" />
          <stop offset="1" stopColor="#5ad1ff" />
        </linearGradient>
      </defs>
      <circle
        cx="60"
        cy="60"
        r="46"
        fill="none"
        stroke="rgb(255 255 255 / 0.07)"
        strokeWidth="10"
      />
      <circle
        cx="60"
        cy="60"
        r="46"
        fill="none"
        stroke="url(#ring-art)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray="289"
        strokeDashoffset="95"
        transform="rotate(-90 60 60)"
        className="transition-[stroke-dashoffset] duration-1000 ease-out-expo group-hover:[stroke-dashoffset:60]"
      />
      <text x="60" y="66" textAnchor="middle" className="fill-fg text-[20px] font-semibold">
        67%
      </text>
    </svg>
  );
}

function RouteArt() {
  return (
    <svg viewBox="0 0 220 110" className="h-full w-full">
      <path
        d="M20 85 C 70 85, 70 25, 110 25 S 160 55, 200 30"
        fill="none"
        stroke="rgb(255 255 255 / 0.1)"
        strokeWidth="2"
      />
      <path
        d="M20 85 C 70 85, 70 25, 110 25 S 160 55, 200 30"
        fill="none"
        stroke="#8b7cff"
        strokeWidth="2"
        strokeDasharray="6 6"
        className="animate-flow"
      />
      <path
        d="M20 85 C 80 85, 120 90, 200 30"
        fill="none"
        stroke="rgb(255 255 255 / 0.08)"
        strokeWidth="1.5"
      />
      {[
        [20, 85, "#fafafa"],
        [110, 25, "#8b7cff"],
        [200, 30, "#5ad1ff"],
      ].map(([x, y, c]) => (
        <circle key={`${x}`} cx={x} cy={y} r="6" fill="#000" stroke={c as string} strokeWidth="2" />
      ))}
    </svg>
  );
}

function WeeksArt() {
  const weeks = [60, 85, 45, 100, 70, 90];
  return (
    <div className="flex h-full items-end gap-2">
      {weeks.map((h, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
          <div
            className="w-full rounded-md bg-linear-to-t from-brand/30 to-brand-2/60 transition-transform duration-700 ease-out-expo origin-bottom group-hover:scale-y-110"
            style={{ height: `${h * 0.8}px`, transitionDelay: `${i * 40}ms` }}
          />
          <span className="text-[10px] text-subtle">W{i + 1}</span>
        </div>
      ))}
    </div>
  );
}
