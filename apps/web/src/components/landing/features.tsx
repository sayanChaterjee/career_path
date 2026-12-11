import { Database, GitBranch, LockKeyhole, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { FadeIn } from "@/components/fx/reveal";
import { SectionIntro } from "./demos";

export function Features() {
  return (
    <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-24 sm:px-8">
      <SectionIntro
        kicker="Built carefully"
        title="Grounded answers, not confident guesses."
        body="Every number on the page traces back to data you can inspect: the words in your resume, a skills graph built from public taxonomies, and career moves people actually made."
      />
      <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-2">
        <Panel
          color="violet"
          icon={<Database />}
          title="A real skills graph"
          body="19,335 skills and 113,417 aliases merged from ESCO, O*NET, Wikidata and Stack Overflow, so “k8s” and “Kubernetes” are the same thing."
        >
          <AliasArt />
        </Panel>
        <Panel
          color="sky"
          icon={<GitBranch />}
          title="Routes people take"
          body="Next roles ranked by how often people actually make the move, then personalised by the skills you already have."
        >
          <RouteArt />
        </Panel>
        <Panel
          color="green"
          icon={<LockKeyhole />}
          title="Private by default"
          body="Emails, phone numbers and links are removed before any model reads your resume. Only you can see your resumes and plans, and deleting your account deletes them."
        >
          <RedactArt />
        </Panel>
        <Panel
          color="amber"
          icon={<ShieldCheck />}
          title="AI with a fallback for everything"
          body="Each model call is checked. When a provider is slow or out of quota the next one takes over, and a rule-based planner is always there."
        >
          <ChainArt />
        </Panel>
      </div>
    </section>
  );
}

const TINTS = {
  violet: ["bg-brand/12 text-accent-fg", "bg-brand/15"],
  sky: ["bg-sky-500/12 text-sky-600 dark:text-sky-300", "bg-sky-500/12"],
  green: ["bg-emerald-500/12 text-good", "bg-emerald-500/12"],
  amber: ["bg-amber-500/14 text-warn", "bg-amber-500/12"],
} as const;

function Panel({
  color,
  icon,
  title,
  body,
  children,
}: {
  color: keyof typeof TINTS;
  icon: ReactNode;
  title: string;
  body: string;
  children: ReactNode;
}) {
  const tint = TINTS[color];
  return (
    <div className="group relative isolate overflow-hidden bg-ink">
      <div
        aria-hidden
        className={`absolute -top-24 -right-24 -z-10 size-64 rounded-full opacity-60 blur-3xl transition-opacity duration-700 group-hover:opacity-100 ${tint[1]}`}
      />
      <FadeIn className="flex h-full flex-col p-6 sm:p-8">
        <span
          className={`flex size-9 items-center justify-center rounded-xl [&>svg]:size-4 ${tint[0]}`}
        >
          {icon}
        </span>
        <h3 className="mt-5 text-lg font-bold tracking-tight">{title}</h3>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{body}</p>
        <div className="mt-8 flex flex-1 items-end">{children}</div>
      </FadeIn>
    </div>
  );
}

function AliasArt() {
  const rows = [
    [["k8s", "kube", "K8S"], "Kubernetes"],
    [["Postgres", "psql", "PostgresDB"], "PostgreSQL"],
    [["GH Actions", "github workflows"], "GitHub Actions"],
  ] as const;
  return (
    <div className="w-full space-y-2">
      {rows.map(([aliases, canonical]) => (
        <div key={canonical} className="flex items-center gap-2 text-xs">
          <div className="flex min-w-0 flex-1 flex-wrap justify-start gap-1">
            {aliases.map((a) => (
              <span
                key={a}
                className="rounded-md border border-line bg-raised px-1.5 py-0.5 font-mono text-subtle"
              >
                {a}
              </span>
            ))}
          </div>
          <span className="text-subtle">→</span>
          <span className="w-32 rounded-md bg-inverse px-2 py-0.5 text-center font-medium text-inverse-fg">
            {canonical}
          </span>
        </div>
      ))}
    </div>
  );
}

export function RouteArt() {
  const nodes = [
    { x: 36, y: 70, label: "Backend", strong: true },
    { x: 165, y: 30, label: "Cloud", strong: true },
    { x: 165, y: 110, label: "Full-stack", strong: false },
    { x: 294, y: 30, label: "Architect", strong: true },
    { x: 294, y: 110, label: "Platform", strong: false },
  ];
  const edges = [
    [0, 1, 3],
    [0, 2, 1.5],
    [1, 3, 3],
    [1, 4, 1.5],
    [2, 4, 1],
  ] as const;
  return (
    <svg viewBox="0 0 330 140" className="w-full" aria-hidden>
      {edges.map(([a, b, w]) => {
        const p = nodes[a]!;
        const q = nodes[b]!;
        return (
          <path
            key={`${a}${b}`}
            d={`M${p.x + 32} ${p.y} C ${(p.x + q.x) / 2 + 10} ${p.y}, ${(p.x + q.x) / 2 - 10} ${q.y}, ${q.x - 32} ${q.y}`}
            fill="none"
            stroke={w >= 3 ? "var(--fg)" : "var(--line-strong)"}
            strokeWidth={w >= 3 ? 1.6 : 1.2}
            strokeDasharray={w >= 3 ? "4 4" : undefined}
            className={w >= 3 ? "animate-flow" : undefined}
          />
        );
      })}
      {nodes.map((n) => (
        <g key={n.label}>
          <rect
            x={n.x - 32}
            y={n.y - 11}
            width="64"
            height="22"
            rx="11"
            fill={n.strong ? "var(--inverse)" : "var(--raised)"}
            stroke="var(--line-strong)"
          />
          <text
            x={n.x}
            y={n.y + 3.5}
            textAnchor="middle"
            fontSize="9"
            fontWeight="500"
            fill={n.strong ? "var(--inverse-fg)" : "var(--muted)"}
          >
            {n.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function RedactArt() {
  return (
    <div className="w-full rounded-xl border border-line bg-raised p-4 font-mono text-[11px] leading-6 text-muted">
      <p>
        <span className="text-subtle line-through decoration-bad/60">asha.v@mail.example</span>{" "}
        <span className="rounded bg-wash-strong px-1 text-fg">[email]</span>
      </p>
      <p>
        <span className="text-subtle line-through decoration-bad/60">+91 98•••••210</span>{" "}
        <span className="rounded bg-wash-strong px-1 text-fg">[phone]</span>
      </p>
      <p>
        <span className="text-subtle line-through decoration-bad/60">github.com/asha-v</span>{" "}
        <span className="rounded bg-wash-strong px-1 text-fg">[link]</span>
      </p>
      <p className="text-fg">Built Spring Boot services on PostgreSQL…</p>
    </div>
  );
}

function ChainArt() {
  const chain = [
    { name: "gpt-oss-20b", note: "primary", state: "ok" },
    { name: "gpt-oss-120b", note: "quota fallback", state: "idle" },
    { name: "Gemini Flash-Lite", note: "provider fallback", state: "idle" },
    { name: "Rule-based planner", note: "always available", state: "idle" },
  ];
  return (
    <ol className="w-full space-y-1.5">
      {chain.map((c, i) => (
        <li
          key={c.name}
          className="flex items-center gap-3 rounded-lg border border-line bg-raised px-3 py-2 text-xs"
        >
          <span className="w-4 text-subtle tabular-nums">{i + 1}</span>
          <span
            className={
              c.state === "ok"
                ? "size-1.5 rounded-full bg-good-dot"
                : "size-1.5 rounded-full bg-line-strong"
            }
          />
          <span className="font-medium">{c.name}</span>
          <span className="ml-auto text-subtle">{c.note}</span>
        </li>
      ))}
    </ol>
  );
}
