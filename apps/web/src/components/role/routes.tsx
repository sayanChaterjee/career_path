"use client";

import { Fragment, useState } from "react";
import type { PathList, TransitionSource } from "@careerpath/contracts";
import { InView } from "@/components/fx/in-view";
import { step } from "@/components/ui/mark";
import { cx } from "@/lib/cx";
import { pct } from "@/lib/format";

type Path = PathList["items"][number];

const SOURCE_TEXT: Record<TransitionSource, string> = {
  onet_related: "O*NET lists the two occupations as related.",
  shared_occupation: "Both roles fall under the same O*NET occupation.",
  esco_broader: "ESCO files one occupation under the other.",
  manual: "A common move, added by hand.",
};

export function Routes({ data }: { data: PathList }) {
  const [selected, setSelected] = useState(0);
  const paths = data.items;
  const path = paths[selected];

  return (
    <section className="mt-10">
      <h2 className="text-xl">Routes there</h2>
      {!path ? (
        <p className="mt-2 max-w-[44rem] text-muted">
          No common route from {data.from.title} to {data.to.title} within four moves. The plan
          treats it as a direct jump.
        </p>
      ) : (
        <>
          <InView
            role="radiogroup"
            aria-label="Choose a route"
            className="mt-3 border-b border-line"
          >
            {paths.map((p, i) => (
              <Route
                key={p.steps.map((s) => s.slug).join(">")}
                path={p}
                selected={i === selected}
                onSelect={() => setSelected(i)}
              />
            ))}
          </InView>
          <details className="mt-2">
            <summary className="min-h-11 cursor-pointer py-2.5">Why this route</summary>
            <Why path={path} />
          </details>
        </>
      )}
    </section>
  );
}

function Route({
  path,
  selected,
  onSelect,
}: {
  path: Path;
  selected: boolean;
  onSelect: () => void;
}) {
  const last = path.steps.length - 1;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className="group flex w-full flex-col gap-x-6 gap-y-3 border-t border-line py-3.5 text-left lg:flex-row lg:items-center"
    >
      <span className="lg:w-36 lg:shrink-0">
        <span
          className={cx(
            "block text-[15px] transition-colors",
            selected ? "font-medium" : "text-muted group-hover:text-fg",
          )}
        >
          {path.hops === 1 ? "Direct move" : `${path.hops} moves`}
        </span>
        <span className="block text-[15px] text-subtle tabular-nums">
          {pct(path.likelihood)} strength
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start lg:flex-row lg:items-center">
        {path.steps.map((s, i) => {
          const width = 2 + Math.round((s.strength ?? 0) * 6);
          const line = cx("transition-colors", selected ? "bg-field" : "bg-line-strong");
          return (
            <Fragment key={s.slug}>
              {i > 0 && (
                <>
                  <span
                    aria-hidden
                    className={cx("in-grow min-w-5 flex-1 max-lg:hidden", line)}
                    style={{ ...step(i), height: width }}
                  />
                  <span
                    aria-hidden
                    className={cx("in-drop ml-7 h-6 lg:hidden", line)}
                    style={{ ...step(i), width }}
                  />
                </>
              )}
              <span
                className={cx(
                  "rounded-lg border px-3.5 py-2 leading-snug",
                  i === last ? "border-fg bg-inverse text-inverse-fg" : "border-line bg-raised",
                )}
              >
                <span className="block font-medium">{s.title}</span>
                <span
                  className={cx(
                    "block text-sm tabular-nums",
                    i === last ? "opacity-80" : "text-subtle",
                  )}
                >
                  {i === 0
                    ? "You are here"
                    : s.readiness === null
                      ? "Target"
                      : `${pct(s.readiness)} covered`}
                </span>
              </span>
            </Fragment>
          );
        })}
      </span>
    </button>
  );
}

function Why({ path }: { path: Path }) {
  return (
    <div className="max-w-[44rem] pb-2">
      <ol className="space-y-3">
        {path.steps.slice(1).map((s, i) => (
          <li key={s.slug}>
            <span className="font-medium">
              {path.steps[i]!.title} → {s.title}
            </span>
            <span className="text-subtle">, {pct(s.strength ?? 0)} move strength</span>
            <span className="block text-muted">
              {s.sources.length > 0
                ? s.sources.map((source) => SOURCE_TEXT[source]).join(" ")
                : "No source recorded for this move."}
              {s.readiness !== null && ` You already cover ${pct(s.readiness)} of this role.`}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[15px] text-subtle">
        Route strength multiplies the strength of each move. Strengths come from public occupation
        data (O*NET, ESCO) and a few hand-picked moves, not from tracking real careers, so treat a
        route as a well-trodden option, not a forecast. Thicker lines are stronger moves.
      </p>
    </div>
  );
}
