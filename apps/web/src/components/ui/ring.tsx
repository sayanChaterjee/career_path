"use client";

import { m } from "motion/react";
import { AnimatedNumber } from "./number";

export function Ring({
  value,
  size = 132,
  label,
}: {
  value: number;
  size?: number;
  label: string;
}) {
  const r = 52;
  const good = value >= 0.6;
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <defs>
          <linearGradient id="ring-fill" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor={good ? "#34d399" : "#8b7cff"} />
            <stop offset="1" stopColor={good ? "#5eead4" : "#5ad1ff"} />
          </linearGradient>
        </defs>
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="rgb(255 255 255 / 0.06)"
          strokeWidth="9"
        />
        <m.circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="url(#ring-fill)"
          strokeWidth="9"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.max(0.01, value) }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
          style={{
            filter: `drop-shadow(0 0 6px ${good ? "rgb(52 211 153 / 0.5)" : "rgb(139 124 255 / 0.55)"})`,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <AnimatedNumber
          value={Math.round(value * 100)}
          suffix="%"
          className="text-3xl font-semibold tracking-tight tabular-nums"
        />
        <span className="text-[11px] tracking-wider text-subtle uppercase">ready</span>
      </div>
    </div>
  );
}
