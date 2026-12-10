"use client";

import { useRef, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";

export function Card({
  className,
  children,
  glow = true,
  ...props
}: ComponentProps<"section"> & { glow?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const track = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || !glow) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--y", `${e.clientY - rect.top}px`);
  };
  return (
    <section
      ref={ref}
      onPointerMove={track}
      className={cx(
        "group/card relative isolate overflow-hidden rounded-2xl border border-line bg-raised/80 p-5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06)] backdrop-blur-sm sm:p-6",
        className,
      )}
      {...props}
    >
      {glow && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover/card:opacity-100"
          style={{
            background:
              "radial-gradient(420px circle at var(--x, 50%) var(--y, 0%), rgb(139 124 255 / 0.09), transparent 45%)",
          }}
        />
      )}
      {children}
    </section>
  );
}

export function CardTitle({
  children,
  aside,
  icon,
}: {
  children: ReactNode;
  aside?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[11px] font-medium tracking-[0.14em] text-subtle uppercase">
        {icon && <span className="text-brand [&>svg]:size-3.5">{icon}</span>}
        {children}
      </h2>
      {aside}
    </div>
  );
}
