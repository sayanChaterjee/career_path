"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { cx } from "@/lib/cx";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const OPTIONS = [
  { value: "light", label: "Light theme", Icon: Sun },
  { value: "system", label: "System theme", Icon: Monitor },
  { value: "dark", label: "Dark theme", Icon: Moon },
] as const;

function apply(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  if (theme !== "system") root.classList.add(theme);
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie =
    theme === "system"
      ? `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`
      : `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax${secure}`;
}

export function ThemeToggle({ initial, className }: { initial: Theme; className?: string }) {
  const [theme, setTheme] = useState<Theme>(initial);
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cx(
        "inline-flex items-center gap-0.5 rounded-full border border-line bg-wash p-0.5",
        className,
      )}
    >
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          aria-label={label}
          title={label}
          onClick={() => {
            apply(value);
            setTheme(value);
          }}
          className={cx(
            "flex size-7 items-center justify-center rounded-full transition-colors [&>svg]:size-3.5",
            theme === value
              ? "bg-raised text-fg shadow-(--shadow-card) ring-1 ring-line"
              : "text-subtle hover:text-fg",
          )}
        >
          <Icon aria-hidden />
        </button>
      ))}
    </div>
  );
}
