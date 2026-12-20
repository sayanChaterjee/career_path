import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

export const INPUT =
  "w-full rounded-lg border border-line-strong bg-raised text-base text-fg transition-colors placeholder:text-subtle hover:border-subtle";

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className={cx("relative", className)}>
      <select
        className={cx(INPUT, "h-11 cursor-pointer appearance-none truncate pr-10 pl-3.5")}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        strokeWidth={1.75}
        className="pointer-events-none absolute top-1/2 right-3 size-[18px] -translate-y-1/2 text-subtle"
      />
    </div>
  );
}
