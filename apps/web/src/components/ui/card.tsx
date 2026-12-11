import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/cx";

export function Card({ className, children, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cx(
        "relative rounded-2xl border border-line bg-raised p-5 shadow-(--shadow-card) sm:p-6",
        className,
      )}
      {...props}
    >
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
