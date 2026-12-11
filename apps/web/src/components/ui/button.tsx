import Link from "next/link";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "contrast" | "brand" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3.5 text-xs gap-1.5",
  md: "h-10 px-5 text-sm gap-2",
  lg: "h-12 px-6 text-[15px] gap-2.5",
};

const VARIANTS: Record<Variant, string> = {
  primary: "bg-inverse text-inverse-fg hover:opacity-85",
  contrast: "bg-inverse-fg text-inverse hover:opacity-90",
  brand:
    "bg-brand-solid text-white hover:opacity-90 shadow-[0_8px_24px_-12px_var(--color-brand-solid)]",
  secondary: "border border-line-strong bg-raised text-fg hover:bg-wash-strong",
  ghost: "text-muted hover:text-fg hover:bg-wash-strong",
  danger: "text-bad hover:bg-bad/10",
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
    "relative inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap transition-[background,color,border,opacity,transform] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 [&>svg]:size-4",
    SIZES[size],
    VARIANTS[variant],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonStyles({ variant, size, className })} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonStyles({ variant, size, className })} {...props} />;
}
