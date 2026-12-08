"use client";

import { useState } from "react";
import type { PathList } from "@careerpath/contracts";
import { pct } from "@/lib/format";
import { Card, CardTitle, cx } from "./ui";

const W = 176;
const H = 54;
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
  for (const n of nodes.values()) {
    const inCol = rows[n.col]!;
    n.row += (maxRows - inCol) / 2;
  }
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

const short = (t: string) => (t.length > 24 ? `${t.slice(0, 23)}…` : t);

export function PathGraph({ data }: { data: PathList }) {
  const [selected, setSelected] = useState(0);
  const paths = data.items;

  if (paths.length === 0)
    return (
      <Card>
        <CardTitle>Routes</CardTitle>
        <p className="text-sm text-zinc-500">
          No common route from {data.from.title} to {data.to.title} within four moves. The plan
          below treats it as a direct jump.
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
        aside={
          <span className="text-xs text-zinc-500">
            {data.inferred ? "start inferred" : "start chosen"}
          </span>
        }
      >
        Routes from {data.from.title}
      </CardTitle>
      <div className="overflow-x-auto pb-2">
        <svg
          viewBox={`-2 -2 ${width + 4} ${height + 4}`}
          role="img"
          aria-label={`Career routes from ${data.from.title} to ${data.to.title}`}
          className="h-auto w-full"
          style={{ minWidth: Math.min(width, 480), maxWidth: width + 4 }}
        >
          {edges.map((e) => {
            const a = pos(nodes.get(e.from)!);
            const b = pos(nodes.get(e.to)!);
            const x1 = a.x + W;
            const y1 = a.y + H / 2;
            const x2 = b.x;
            const y2 = b.y + H / 2;
            const mid = (x1 + x2) / 2;
            const active = e.paths.includes(selected);
            return (
              <path
                key={`${e.from}>${e.to}`}
                d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                fill="none"
                strokeWidth={1 + 3 * e.strength}
                className={cx(
                  active ? "stroke-indigo-500" : "stroke-zinc-300 dark:stroke-zinc-700",
                )}
              >
                <title>{`${Math.round(e.strength * 100)}% move strength`}</title>
              </path>
            );
          })}
          {[...nodes.values()].map((n) => {
            const { x, y } = pos(n);
            const start = n.slug === data.from.slug;
            const target = n.slug === data.to.slug;
            const active = onPath.has(n.slug);
            return (
              <g key={n.slug} transform={`translate(${x} ${y})`}>
                <rect
                  width={W}
                  height={H}
                  rx={10}
                  className={cx(
                    "stroke-[1.5]",
                    target
                      ? "fill-indigo-600 stroke-indigo-600"
                      : active
                        ? "fill-white stroke-indigo-500 dark:fill-zinc-900"
                        : "fill-white stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700",
                  )}
                />
                <text
                  x={12}
                  y={22}
                  className={cx(
                    "text-[13px] font-medium",
                    target ? "fill-white" : "fill-zinc-900 dark:fill-zinc-100",
                  )}
                >
                  {short(n.title)}
                  <title>{n.title}</title>
                </text>
                <text
                  x={12}
                  y={40}
                  className={cx("text-[11px]", target ? "fill-indigo-100" : "fill-zinc-500")}
                >
                  {start
                    ? "you are here"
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
      <ul className="mt-3 space-y-1">
        {paths.map((p, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => setSelected(i)}
              className={cx(
                "w-full rounded-lg px-3 py-2 text-left text-sm transition-colors",
                i === selected
                  ? "bg-indigo-50 dark:bg-indigo-950/50"
                  : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60",
              )}
            >
              <span className="font-medium">
                {p.hops === 1 ? "Direct move" : `${p.hops} moves`}
              </span>
              <span className="text-zinc-500">
                {" "}
                · {p.steps.map((s) => s.title).join(" → ")} · route strength {pct(p.likelihood)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-zinc-500">
        Route strength multiplies the strength of each move: how common and well-documented it is.
        Thicker lines are stronger moves.
      </p>
    </Card>
  );
}
