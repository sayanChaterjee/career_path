import Link from "next/link";
import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "destructive" | "field";
type Size = "sm" | "md";

const SIZES: Record<Size, string> = {
  sm: "min-h-11 px-4 text-[15px]",
  md: "min-h-12 px-5 text-base",
};

const VARIANTS: Record<Variant, string> = {
  primary: "bg-inverse text-inverse-fg hover:bg-fg/85",
  secondary: "border border-line-strong text-fg hover:bg-elevated",
  ghost: "text-muted hover:bg-elevated hover:text-fg",
  danger: "text-bad hover:bg-bad/10",
  destructive: "bg-bad text-ink hover:bg-bad/85",
  field: "bg-field text-on-field hover:bg-field/85",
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
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-[background-color,color,opacity,transform] duration-150 ease-out-expo active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&>svg]:size-[18px]",
    SIZES[size],
    VARIANTS[variant],
    className,
  );
}

export function Button({
  variant,
  size,
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonStyles({ variant, size, className })} {...props} />;
}

export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonStyles({ variant, size, className })} {...props} />;
}
