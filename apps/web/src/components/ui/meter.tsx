"use client";

import { m } from "motion/react";
import { cx } from "@/lib/cx";

const FILLS = {
  brand: "from-brand to-brand-2",
  good: "from-good-dot to-good-dot",
  neutral: "from-subtle to-subtle",
} as const;

export function Meter({
  value,
  tone = "brand",
  className,
  label,
}: {
  value: number;
  tone?: keyof typeof FILLS;
  className?: string;
  label?: string;
}) {
  const width = Math.max(2, Math.min(100, value * 100));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className={cx("h-1.5 w-full overflow-hidden rounded-full bg-track", className)}
    >
      <m.div
        className={cx("h-full rounded-full bg-linear-to-r", FILLS[tone])}
        initial={{ width: "0%" }}
        animate={{ width: `${width}%` }}
        transition={{ type: "spring", stiffness: 70, damping: 18, mass: 0.8 }}
      />
    </div>
  );
}
