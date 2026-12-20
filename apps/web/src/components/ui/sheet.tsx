import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

export function Sheet({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("rounded-sm border border-line bg-raised", className)} {...props} />;
}

export function Field({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("overflow-hidden rounded-xl bg-field", className)} {...props} />;
}
