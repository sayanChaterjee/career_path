"use client";

import { Check, CornerDownLeft, FileSearch, Repeat, Route, Sparkles, X } from "lucide-react";
import { m } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { at, useTimeline } from "./timeline";
import { AppWindow } from "./window";

const TABS = [
  {
    id: "extract",
    icon: <FileSearch />,
    title: "Extract",
    body: "Skills found in your resume, each with the words that prove it.",
  },
  {
    id: "gap",
    icon: <Route />,
    title: "Compare",
    body: "Readiness for a target role, counting skills that transfer.",
  },
  {
    id: "plan",
    icon: <Sparkles />,
    title: "Plan",
    body: "A weekly plan you can revise by asking for what you need.",
  },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function Demos() {
  const [tab, setTab] = useState<TabId>("extract");
  const [auto, setAuto] = useState(true);
  const next = () => {
    const i = TABS.findIndex((t) => t.id === tab);
    setTab(TABS[(i + 1) % TABS.length]!.id);
  };
  return (
    <section
      id="how"
      className="relative isolate mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-24 sm:px-8"
    >
      <SectionIntro
        kicker="How it works"
        title="From a PDF to a plan you can start on Monday."
        body="Three steps, each one checked: extraction is grounded in your words, the gap is computed from a skills graph, and the plan is validated before you see it."
      />
      <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => {
              setAuto(false);
              setTab(t.id);
            }}
            className={cx(
              "group relative bg-raised/70 p-5 text-left backdrop-blur transition-colors sm:p-6",
              tab === t.id ? "bg-raised!" : "hover:bg-raised",
            )}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <span
                className={cx(
                  "flex size-7 items-center justify-center rounded-lg border border-line [&>svg]:size-3.5",
                  tab === t.id ? "bg-inverse text-inverse-fg" : "bg-raised text-muted",
                )}
              >
                {t.icon}
              </span>
              <span className="text-subtle tabular-nums">0{i + 1}</span>
              {t.title}
            </span>
            <span className="mt-2 block text-sm leading-relaxed text-muted">{t.body}</span>
            {tab === t.id && (
              <m.span
                className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-fg"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
          </button>
        ))}
      </div>
      <div className="relative mt-6">
        <div
          aria-hidden
          className="absolute inset-x-10 -top-6 bottom-10 -z-10 rounded-[3rem] bg-linear-to-r from-(--glow-1) to-(--glow-2) blur-3xl"
        />
        {tab === "extract" && <ExtractDemo key="extract" onDone={auto ? next : undefined} />}
        {tab === "gap" && <GapDemo key="gap" onDone={auto ? next : undefined} />}
        {tab === "plan" && <PlanDemo key="plan" onDone={auto ? next : undefined} />}
      </div>
    </section>
  );
}

export function SectionIntro({
  kicker,
  title,
  body,
}: {
  kicker: string;
  title: string;
  body: string;
}) {
  return (
    <div className="grid gap-6 border-t border-line pt-8 text-center md:grid-cols-[1fr_1.1fr] md:gap-12 md:text-left">
      <div>
        <p className="text-xs font-medium tracking-[0.16em] text-subtle uppercase">{kicker}</p>
        <h2 className="mt-3 text-3xl leading-[1.1] font-bold tracking-[-0.02em] text-balance sm:text-[2.8rem]">
          {title}
        </h2>
      </div>
      <p className="mx-auto max-w-xl self-end text-base leading-relaxed text-muted sm:text-lg md:mx-0 md:max-w-none">
        {body}
      </p>
    </div>
  );
}

function useDone(finished: boolean, onDone?: () => void) {
  useEffect(() => {
    if (!finished || !onDone) return;
    const id = setTimeout(onDone, 3200);
    return () => clearTimeout(id);
  }, [finished, onDone]);
}

const RESUME = [
  { text: "Senior Backend Engineer, payments startup · 2021 to now", marks: [] },
  {
    text: "Designed payment APIs in Go serving 4k requests a second.",
    marks: ["payment APIs", "Go"],
  },
  {
    text: "Cut p95 latency by 60% with Redis caching.",
    marks: ["Redis caching"],
  },
  {
    text: "Led the move from a monolith to services on Kubernetes.",
    marks: ["from a monolith to services", "Kubernetes"],
  },
  { text: "Mentored four engineers and ran design reviews.", marks: ["Mentored four engineers"] },
];

const FOUND = [
  { name: "Go", quote: "in Go", score: 0.97 },
  { name: "API design", quote: "payment APIs", score: 0.88 },
  { name: "Redis", quote: "Redis caching", score: 0.96 },
  { name: "Microservices", quote: "from a monolith to services", score: 0.84 },
  { name: "Kubernetes", quote: "services on Kubernetes", score: 0.96 },
  { name: "Mentoring", quote: "Mentored four engineers", score: 0.79 },
];

function marked(text: string, marks: string[], on: boolean) {
  if (!marks.length) return text;
  const parts: ReactNode[] = [];
  let rest = text;
  let k = 0;
  for (const mark of marks) {
    const i = rest.indexOf(mark);
    if (i < 0) continue;
    parts.push(rest.slice(0, i));
    parts.push(
      <span
        key={k++}
        className={cx(
          "rounded-[3px] transition-colors duration-500",
          on ? "bg-brand/15 text-fg" : "bg-transparent",
        )}
      >
        {mark}
      </span>,
    );
    rest = rest.slice(i + mark.length);
  }
  parts.push(rest);
  return parts;
}

function ExtractDemo({ onDone }: { onDone?: () => void }) {
  const { ref, elapsed, replay, finished } = useTimeline(5200);
  useDone(finished, onDone);
  const scan = at(elapsed, 200, 2400);
  const count = FOUND.filter((_, i) => elapsed > 2600 + i * 260).length;
  return (
    <div ref={ref}>
      <AppWindow path="resumes/r_8f2c" elapsed={elapsed} onReplay={replay}>
        <div className="grid md:grid-cols-[1.15fr_1fr]">
          <div className="relative overflow-hidden border-b border-line p-6 md:border-r md:border-b-0 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-wash-strong px-2 py-0.5 font-mono text-xs text-muted">
                [link]
              </span>
              <span className="rounded-md bg-wash-strong px-2 py-0.5 font-mono text-xs text-muted">
                [email]
              </span>
              <span className="rounded-md bg-wash-strong px-2 py-0.5 font-mono text-xs text-muted">
                [phone]
              </span>
            </div>
            <p className="mt-2 text-[11px] text-subtle">
              Contact details are redacted before any model sees the text.
            </p>
            <div className="mt-6 space-y-3 text-sm leading-relaxed text-muted">
              {RESUME.map((line, i) => (
                <p key={i} className={i === 0 ? "font-medium text-fg" : ""}>
                  {marked(line.text, line.marks, scan > (i + 0.6) / RESUME.length)}
                </p>
              ))}
            </div>
            {scan > 0 && scan < 1 && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 h-16 bg-linear-to-b from-transparent via-brand/10 to-transparent"
                style={{ top: `${scan * 100}%`, transform: "translateY(-50%)" }}
              />
            )}
          </div>
          <div className="p-6 sm:p-8">
            <div className="flex items-baseline justify-between">
              <p className="text-xs font-medium tracking-[0.14em] text-subtle uppercase">
                Skills found
              </p>
              <span className="text-2xl font-semibold tracking-tight tabular-nums">{count}</span>
            </div>
            <ul className="mt-4 space-y-2">
              {FOUND.map((s, i) => {
                const show = at(elapsed, 2600 + i * 260, 350);
                return (
                  <li
                    key={s.name}
                    className="flex items-center gap-3 rounded-xl border border-line bg-ink px-3 py-2 transition-[opacity,transform] duration-300"
                    style={{ opacity: show, transform: `translateY(${(1 - show) * 6}px)` }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{s.name}</span>
                      <span className="block truncate font-mono text-[11px] text-subtle">
                        “{s.quote}”
                      </span>
                    </span>
                    <span className="h-1 w-14 overflow-hidden rounded-full bg-track">
                      <span
                        className="block h-full rounded-full bg-fg transition-[width] duration-700"
                        style={{ width: `${show * s.score * 100}%` }}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </AppWindow>
    </div>
  );
}

const MET = ["Linux", "Docker", "Kubernetes", "Terraform", "Python"];
const TRANSFER = [{ need: "GitLab CI", have: "GitHub Actions" }];
const MISSING = ["Amazon Web Services", "Identity and access management", "Cloud networking"];

function GapDemo({ onDone }: { onDone?: () => void }) {
  const { ref, elapsed, replay, finished } = useTimeline(4600);
  useDone(finished, onDone);
  const ready = 0.68 * easeOut(at(elapsed, 300, 1600));
  const r = 52;
  const c = 2 * Math.PI * r;
  let n = 0;
  const step = () => at(elapsed, 900 + n++ * 220, 300);
  return (
    <div ref={ref}>
      <AppWindow path="resumes/r_8f2c/roles/cloud-engineer" elapsed={elapsed} onReplay={replay}>
        <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-[auto_1fr] md:items-center">
          <div className="flex flex-col items-center gap-3">
            <div className="relative size-40">
              <svg viewBox="0 0 120 120" className="size-full -rotate-90">
                <circle cx="60" cy="60" r={r} fill="none" stroke="var(--track)" strokeWidth="8" />
                <circle
                  cx="60"
                  cy="60"
                  r={r}
                  fill="none"
                  stroke="var(--fg)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={c * (1 - ready)}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-4xl font-semibold tracking-tight tabular-nums">
                  {Math.round(ready * 100)}%
                </span>
                <span className="text-[11px] tracking-wider text-subtle uppercase">ready</span>
              </div>
            </div>
            <p className="text-center text-sm text-muted">
              Backend developer <span className="text-subtle">→</span>{" "}
              <span className="font-medium text-fg">Cloud engineer</span>
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Column title="You have" tone="good" count={MET.length}>
              {MET.map((s) => (
                <Item key={s} show={step()} icon={<Check />} tone="good">
                  {s}
                </Item>
              ))}
            </Column>
            <Column title="Transfers" tone="warn" count={TRANSFER.length}>
              {TRANSFER.map((s) => (
                <Item key={s.need} show={step()} icon={<Repeat />} tone="warn">
                  {s.need}
                  <span className="block text-[11px] font-normal text-subtle">via {s.have}</span>
                </Item>
              ))}
            </Column>
            <Column title="To learn" tone="bad" count={MISSING.length}>
              {MISSING.map((s) => (
                <Item key={s} show={step()} icon={<X />} tone="bad">
                  {s}
                </Item>
              ))}
            </Column>
          </div>
        </div>
      </AppWindow>
    </div>
  );
}

function Column({
  title,
  tone,
  count,
  children,
}: {
  title: string;
  tone: "good" | "warn" | "bad";
  count: number;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-xs font-medium tracking-[0.12em] text-subtle uppercase">
        <span
          className={cx(
            "size-1.5 rounded-full",
            tone === "good" ? "bg-good-dot" : tone === "warn" ? "bg-warn-dot" : "bg-bad-dot",
          )}
        />
        {title}
        <span className="ml-auto tabular-nums">{count}</span>
      </p>
      <ul className="space-y-1.5">{children}</ul>
    </div>
  );
}

function Item({
  show,
  icon,
  tone,
  children,
}: {
  show: number;
  icon: ReactNode;
  tone: "good" | "warn" | "bad";
  children: ReactNode;
}) {
  return (
    <li
      className="flex items-start gap-2 rounded-lg border border-line bg-ink px-2.5 py-1.5 text-sm font-medium"
      style={{ opacity: show, transform: `translateY(${(1 - show) * 6}px)` }}
    >
      <span
        className={cx(
          "mt-0.5 [&>svg]:size-3.5",
          tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : "text-bad",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

const PLAN_8 = [
  ["Amazon Web Services", "Core services and the console"],
  ["Amazon Web Services", "Deploy your API on ECS"],
  ["Identity and access management", "Least-privilege roles"],
  ["Identity and access management", "Audit and rotate keys"],
  ["Cloud networking", "VPCs, subnets, security groups"],
  ["Cloud networking", "Private services behind a load balancer"],
  ["GitLab CI", "Port your GitHub Actions pipeline"],
  ["Capstone", "Terraform the whole stack"],
];
const PLAN_6 = [
  ["Amazon Web Services", "Deploy your API on ECS"],
  ["Identity and access management", "Least-privilege roles"],
  ["Cloud networking", "VPCs, subnets, security groups"],
  ["Cloud networking", "Private services behind a load balancer"],
  ["GitLab CI", "Port your GitHub Actions pipeline"],
  ["Capstone", "Terraform the whole stack"],
];
const ASK = "Make it 6 weeks, I start the new job in March.";

function PlanDemo({ onDone }: { onDone?: () => void }) {
  const { ref, elapsed, replay, finished } = useTimeline(7600);
  useDone(finished, onDone);
  const typed = ASK.slice(0, Math.max(0, Math.floor((elapsed - 2000) / 28)));
  const sent = elapsed > 2000 + ASK.length * 28 + 300;
  const revised = elapsed > 5400;
  const weeks = revised ? PLAN_6 : PLAN_8;
  const checks = ["Only skills in your gap", "6 h minimum per skill", "Fits 8 h a week"];
  return (
    <div ref={ref}>
      <AppWindow
        path="resumes/r_8f2c/roles/cloud-engineer/plan"
        elapsed={elapsed}
        onReplay={replay}
      >
        <div className="grid md:grid-cols-[1.5fr_1fr]">
          <div className="border-b border-line p-6 md:border-r md:border-b-0 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">
                {weeks.length} weeks · 8 h a week
                {revised && (
                  <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] text-accent-fg">
                    Revision 1
                  </span>
                )}
              </p>
              <span className="text-xs text-subtle">{weeks.length * 8} h total</span>
            </div>
            <ol
              key={revised ? "six" : "eight"}
              className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {weeks.map(([skill, task], i) => {
                const show = at(elapsed, (revised ? 5400 : 200) + i * 110, 300);
                return (
                  <li
                    key={i}
                    className="rounded-xl border border-line bg-ink p-3"
                    style={{ opacity: show, transform: `translateY(${(1 - show) * 6}px)` }}
                  >
                    <span className="text-[10px] font-medium tracking-wider text-subtle uppercase">
                      Week {i + 1}
                    </span>
                    <span className="mt-1 block text-[13px] leading-snug font-medium">{skill}</span>
                    <span className="mt-1 block text-[11px] leading-snug text-subtle">{task}</span>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="flex flex-col p-6 sm:p-8">
            <p className="text-xs font-medium tracking-[0.14em] text-subtle uppercase">
              Ask for changes
            </p>
            <div className="mt-4 flex-1 space-y-3">
              {sent && (
                <m.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-md bg-inverse px-3.5 py-2 text-sm text-inverse-fg"
                >
                  {ASK}
                </m.div>
              )}
              {sent && (
                <m.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="w-fit max-w-[95%] rounded-2xl rounded-bl-md border border-line bg-wash px-3.5 py-2.5 text-sm"
                >
                  {revised ? (
                    <span>Done: six weeks, the AWS basics folded into the deploy week.</span>
                  ) : (
                    <span className="text-shimmer">Revising the plan…</span>
                  )}
                  <ul className="mt-2 space-y-1">
                    {checks.map((c, i) => (
                      <li
                        key={c}
                        className="flex items-center gap-1.5 text-[11px] text-muted"
                        style={{ opacity: at(elapsed, 4100 + i * 350, 250) }}
                      >
                        <Check className="size-3 text-good" aria-hidden /> {c}
                      </li>
                    ))}
                  </ul>
                </m.div>
              )}
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-full border border-line-strong bg-ink py-1.5 pr-1.5 pl-4 text-sm">
              <span className={cx("min-w-0 flex-1 truncate", sent || !typed ? "text-subtle" : "")}>
                {sent ? "Ask for another change" : typed || "Ask for a change"}
              </span>
              <span className="flex size-7 items-center justify-center rounded-full bg-inverse text-inverse-fg [&>svg]:size-3.5">
                <CornerDownLeft aria-hidden />
              </span>
            </div>
          </div>
        </div>
      </AppWindow>
    </div>
  );
}

function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
}
