"use client";

import { GitFork } from "lucide-react";
import { useState } from "react";
import type { PathList, TransitionSource } from "@careerpath/contracts";
import { Card, CardTitle } from "@/components/ui/card";
import { cx } from "@/lib/cx";
import { pct } from "@/lib/format";

const W = 176;
const H = 56;
const GX = 64;
const GY = 18;

type Node = { slug: string; title: string; col: number; row: number; readiness: number | null };

function layout(paths: PathList["items"], from: string, to: string) {
  const last = Math.max(...paths.map((p) => p.steps.length)) - 1;
  const nodes = new Map<string, Node>();
  paths.forEach((p) =>
    p.steps.forEach((s, i) => {
      const col = s.slug === from ? 0 : s.slug === to ? last : i;
      const existing = nodes.get(s.slug);
      if (existing) existing.col = Math.min(existing.col, col);
      else nodes.set(s.slug, { slug: s.slug, title: s.title, col, row: 0, readiness: s.readiness });
    }),
  );
  const rows: number[] = [];
  for (const n of nodes.values()) {
    n.row = rows[n.col] ?? 0;
    rows[n.col] = n.row + 1;
  }
  const maxRows = Math.max(...rows.filter((r) => r !== undefined));
  for (const n of nodes.values()) n.row += (maxRows - rows[n.col]!) / 2;
  const edges = new Map<string, { from: string; to: string; strength: number; paths: number[] }>();
  paths.forEach((p, pi) =>
    p.steps.slice(1).forEach((s, i) => {
      const fromSlug = p.steps[i]!.slug;
      const key = `${fromSlug}>${s.slug}`;
      const e = edges.get(key) ?? {
        from: fromSlug,
        to: s.slug,
        strength: s.strength ?? 0,
        paths: [],
      };
      e.paths.push(pi);
      edges.set(key, e);
    }),
  );
  return { nodes, edges: [...edges.values()], cols: last + 1, maxRows };
}

const SOURCE_TEXT: Record<TransitionSource, string> = {
  onet_related: "O*NET lists the two occupations as related.",
  shared_occupation: "Both roles fall under the same O*NET occupation.",
  esco_broader: "ESCO files one occupation under the other.",
  manual: "A common move, added by hand.",
};

function RouteWhy({ path }: { path: PathList["items"][number] }) {
  return (
    <div className="mt-3 rounded-xl border border-line bg-wash p-3.5">
      <p className="text-[11px] font-medium tracking-[0.14em] text-subtle uppercase">
        Why this route
      </p>
      <ol className="mt-2 space-y-2.5">
        {path.steps.slice(1).map((s, i) => (
          <li key={s.slug} className="text-sm">
            <span className="font-medium">
              {path.steps[i]!.title} → {s.title}
            </span>
            <span className="text-subtle"> · {pct(s.strength ?? 0)} move strength</span>
            <span className="block text-xs leading-relaxed text-subtle">
              {s.sources.length > 0
                ? s.sources.map((source) => SOURCE_TEXT[source]).join(" ")
                : "No source recorded for this move."}
              {s.readiness !== null && ` You already cover ${pct(s.readiness)} of this role.`}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs leading-relaxed text-subtle">
        Route strength multiplies the strength of each move. Strengths come from public occupation
        data (O*NET, ESCO) and a few hand-picked moves, not from tracking real careers, so treat a
        route as a well-trodden option, not a forecast. Thicker lines are stronger moves.
      </p>
    </div>
  );
}

const short = (t: string) => (t.length > 23 ? `${t.slice(0, 22)}…` : t);

export function PathGraph({ data }: { data: PathList }) {
  const [selected, setSelected] = useState(0);
  const paths = data.items;

  if (paths.length === 0)
    return (
      <Card>
        <CardTitle icon={<GitFork />}>Routes</CardTitle>
        <p className="text-sm leading-relaxed text-subtle">
          No common route from {data.from.title} to {data.to.title} within four moves. The plan
          treats it as a direct jump.
        </p>
      </Card>
    );

  const { nodes, edges, cols, maxRows } = layout(paths, data.from.slug, data.to.slug);
  const width = cols * (W + GX) - GX;
  const height = maxRows * (H + GY) - GY;
  const pos = (n: Node) => ({ x: n.col * (W + GX), y: n.row * (H + GY) });
  const onPath = new Set(paths[selected]!.steps.map((s) => s.slug));

  return (
    <Card>
      <CardTitle
        icon={<GitFork />}
        aside={
          <span className="text-xs text-subtle">
            {data.inferred ? "start inferred" : "start chosen"}
          </span>
        }
      >
        Routes from {data.from.title}
      </CardTitle>
      <div className="-mx-2 overflow-x-auto px-2 pb-2">
        <svg
          viewBox={`-4 -4 ${width + 8} ${height + 8}`}
          role="img"
          aria-label={`Career routes from ${data.from.title} to ${data.to.title}`}
          className="h-auto w-full"
          style={{ minWidth: Math.min(width, 480), maxWidth: width + 8 }}
        >
          <defs>
            <linearGradient
              id="edge-active"
              gradientUnits="userSpaceOnUse"
              x1={0}
              y1={0}
              x2={width}
              y2={0}
            >
              <stop offset="0" stopColor="var(--brand)" />
              <stop offset="1" stopColor="var(--brand-2)" />
            </linearGradient>
          </defs>
          {edges.map((e) => {
            const a = pos(nodes.get(e.from)!);
            const b = pos(nodes.get(e.to)!);
            const x1 = a.x + W;
            const y1 = a.y + H / 2;
            const x2 = b.x;
            const y2 = b.y + H / 2;
            const mid = (x1 + x2) / 2;
            const d = `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
            const active = e.paths.includes(selected);
            return (
              <g key={`${e.from}>${e.to}`}>
                <path
                  d={d}
                  fill="none"
                  strokeWidth={1 + 3 * e.strength}
                  stroke={active ? "url(#edge-active)" : "var(--line-strong)"}
                  className="transition-[stroke] duration-500"
                >
                  <title>{`${Math.round(e.strength * 100)}% move strength`}</title>
                </path>
                {active && (
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--raised)"
                    strokeOpacity={0.8}
                    strokeWidth={1.25}
                    strokeDasharray="2 10"
                    strokeLinecap="round"
                    className="animate-flow"
                  />
                )}
              </g>
            );
          })}
          {[...nodes.values()].map((n) => {
            const { x, y } = pos(n);
            const start = n.slug === data.from.slug;
            const target = n.slug === data.to.slug;
            const active = onPath.has(n.slug);
            return (
              <g
                key={n.slug}
                transform={`translate(${x} ${y})`}
                className="transition-opacity duration-500"
                opacity={active || target || start ? 1 : 0.55}
              >
                <rect
                  width={W}
                  height={H}
                  rx={12}
                  fill={target ? "var(--inverse)" : "var(--raised)"}
                  stroke={
                    target ? "var(--inverse)" : active ? "var(--brand)" : "var(--line-strong)"
                  }
                  strokeWidth={1.25}
                />
                <text
                  x={12}
                  y={23}
                  className={cx("text-[13px] font-medium", target ? "fill-inverse-fg" : "fill-fg")}
                >
                  {short(n.title)}
                  <title>{n.title}</title>
                </text>
                <text
                  x={12}
                  y={41}
                  className={cx(
                    "text-[11px]",
                    target ? "fill-inverse-fg/70" : start ? "fill-brand" : "fill-subtle",
                  )}
                >
                  {start
                    ? "● you are here"
                    : n.readiness !== null
                      ? `${pct(n.readiness)} ready${target ? " · target" : ""}`
                      : target
                        ? "target"
                        : ""}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <ul
        className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-1 md:grid-cols-3"
        role="radiogroup"
        aria-label="Choose a route"
      >
        {paths.map((p, i) => (
          <li key={i}>
            <button
              type="button"
              role="radio"
              aria-checked={i === selected}
              onClick={() => setSelected(i)}
              className={cx(
                "flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors",
                i === selected
                  ? "border-brand/40 bg-brand/[0.08]"
                  : "border-transparent hover:bg-wash-strong",
              )}
            >
              <span
                className={cx(
                  "mt-1 size-3 shrink-0 rounded-full border-2 transition-colors",
                  i === selected ? "border-brand bg-brand/40" : "border-line-strong",
                )}
              />
              <span className="min-w-0">
                <span className="font-medium">
                  {p.hops === 1 ? "Direct move" : `${p.hops} moves`}
                </span>
                <span className="text-subtle"> · strength {pct(p.likelihood)}</span>
                <span className="block truncate text-xs text-subtle">
                  {p.steps.map((s) => s.title).join(" → ")}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {paths[selected] && <RouteWhy path={paths[selected]} />}
    </Card>
  );
}
