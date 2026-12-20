import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/lib/cx";

export const step = (i: number) => ({ "--i": i }) as CSSProperties;

export function Mark({
  children,
  i = 0,
  on = "in-sweep",
}: {
  children: ReactNode;
  i?: number;
  on?: "in-sweep" | "on-sweep";
}) {
  return (
    <mark className={cx("marked", on)} style={step(i)}>
      {children}
    </mark>
  );
}

export function ScanBar({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx("block h-[3px] overflow-hidden rounded-xs bg-elevated", className)}
    >
      <span className="scan block h-full w-2/5 rounded-xs bg-fg" />
    </span>
  );
}
