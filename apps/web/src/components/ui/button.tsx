import Link from "next/link";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "brand" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-[15px] gap-2.5 rounded-xl",
};

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-white text-black hover:bg-zinc-200 shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_8px_24px_-8px_rgb(255_255_255/0.35)]",
  brand: "text-white",
  secondary:
    "border border-line-strong bg-white/[0.04] text-fg hover:bg-white/[0.08] hover:border-white/25",
  ghost: "text-muted hover:text-fg hover:bg-white/[0.06]",
  danger: "text-rose-300 hover:text-rose-200 hover:bg-rose-500/10",
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: Variant;
  size?: Size;
  className?: string;
} = {}) {
  return cx(
    "relative inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background,color,border,box-shadow,transform] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 [&>svg]:size-4",
    SIZES[size],
    VARIANTS[variant],
    className,
  );
}

function BrandFrame({ size }: { size: Size }) {
  const radius = size === "sm" ? "rounded-lg" : "rounded-xl";
  return (
    <>
      <span
        aria-hidden
        className={cx("absolute inset-0 -z-20 animate-border-spin", radius)}
        style={{
          background: "conic-gradient(from var(--angle), #8b7cff, #5ad1ff, #f472b6, #8b7cff)",
        }}
      />
      <span
        aria-hidden
        className={cx(
          "absolute inset-px -z-10 bg-[linear-gradient(180deg,#17151f,#0b0a10)]",
          radius,
        )}
      />
    </>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return (
    <button
      className={buttonStyles({
        variant,
        size,
        className: cx(variant === "brand" && "isolate", className),
      })}
      {...props}
    >
      {variant === "brand" && <BrandFrame size={size} />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return (
    <Link
      className={buttonStyles({
        variant,
        size,
        className: cx(variant === "brand" && "isolate", className),
      })}
      {...props}
    >
      {variant === "brand" && <BrandFrame size={size} />}
      {children}
    </Link>
  );
}
