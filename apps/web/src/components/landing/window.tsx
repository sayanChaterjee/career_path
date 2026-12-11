import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

export function AppWindow({
  path,
  elapsed,
  onReplay,
  children,
}: {
  path: string;
  elapsed: number;
  onReplay: () => void;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line-strong bg-raised shadow-(--shadow-card)">
      <div className="flex items-center gap-3 border-b border-line bg-wash px-4 py-2.5">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-line-strong" />
          <span className="size-2.5 rounded-full bg-line-strong" />
          <span className="size-2.5 rounded-full bg-line-strong" />
        </div>
        <div className="mx-auto truncate rounded-md border border-line bg-raised px-3 py-0.5 font-mono text-[11px] text-subtle">
          careerpath/{path}
        </div>
        <span className="w-12 text-right font-mono text-[11px] text-subtle tabular-nums">
          {(elapsed / 1000).toFixed(1)}s
        </span>
        <button
          type="button"
          onClick={onReplay}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-raised px-2.5 py-0.5 text-[11px] text-muted transition-colors hover:text-fg [&>svg]:size-3"
        >
          <RotateCcw aria-hidden /> Replay
        </button>
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}
