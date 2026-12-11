"use client";

import { ArrowRight, ChevronRight } from "lucide-react";
import { AnimatePresence, m, type Variants } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { SectionLink } from "@/components/fx/smooth-scroll";
import { Logo } from "@/components/layout/logo";
import { UserMenu } from "@/components/layout/user-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import type { Theme } from "@/lib/theme";

const SECTIONS = [
  { id: "how", label: "How it works" },
  { id: "results", label: "Results" },
  { id: "features", label: "Features" },
] as const;

const list: Variants = {
  open: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } },
  closed: {},
};
const item: Variants = {
  open: { opacity: 1, y: 0, filter: "blur(0px)" },
  closed: { opacity: 0, y: 10, filter: "blur(4px)" },
};

function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [threshold]);
  return scrolled;
}

function useActiveSection(enabled: boolean) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const seen = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        const best = [...seen].sort((a, b) => b[1] - a[1])[0];
        setActive(best && best[1] > 0 ? best[0] : null);
      },
      { rootMargin: "-30% 0px -45% 0px", threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [enabled]);
  return enabled ? active : null;
}

export function NavBar({ signedIn, theme }: { signedIn: boolean; theme: Theme }) {
  const pathname = usePathname();
  const scrolled = useScrolled();
  const active = useActiveSection(pathname === "/");
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<{ left: number; width: number } | null>(null);
  const linksRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [activeBox, setActiveBox] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => {
    const root = linksRef.current;
    const el = active ? root?.querySelector<HTMLElement>(`[data-section="${active}"]`) : null;
    const id = requestAnimationFrame(() =>
      setActiveBox(el ? { left: el.offsetLeft, width: el.offsetWidth } : null),
    );
    return () => cancelAnimationFrame(id);
  }, [active, scrolled]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!cardRef.current?.contains(target) && !toggleRef.current?.contains(target))
        setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    const first = cardRef.current?.querySelector<HTMLElement>("a, button");
    first?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const highlight = hover ?? activeBox;
  const pill = scrolled;
  const account = signedIn
    ? { href: "/dashboard", label: "Dashboard" }
    : { href: "/signin", label: "Sign in" };

  return (
    <header className="sticky top-0 z-50 h-16">
      <div
        className={cx(
          "mx-auto flex h-16 items-center justify-between gap-4 transition-[max-width,margin,padding,border-radius,background-color,box-shadow,border-color] duration-500 ease-out-expo",
          pill
            ? "mt-3 h-14 w-[calc(100%-1.5rem)] max-w-3xl rounded-full border border-line-strong bg-raised/70 pr-2 pl-5 shadow-[0_12px_40px_-16px_rgb(0_0_0/0.35)] backdrop-blur-xl"
            : "max-w-6xl border border-transparent border-b-line bg-ink/60 px-5 backdrop-blur-xl sm:px-8",
        )}
      >
        <Logo />
        <div
          ref={linksRef}
          onPointerLeave={() => setHover(null)}
          className="relative hidden items-center text-sm md:flex"
        >
          <span
            aria-hidden
            className={cx(
              "absolute inset-y-0 rounded-full bg-wash-strong transition-[transform,width,opacity] duration-300 ease-out-expo",
              highlight ? "opacity-100" : "opacity-0",
            )}
            style={{
              width: highlight?.width ?? 0,
              transform: `translateX(${highlight?.left ?? 0}px)`,
            }}
          />
          {SECTIONS.map((s) => (
            <SectionLink
              key={s.id}
              section={s.id}
              data-section={s.id}
              aria-current={active === s.id ? "true" : undefined}
              onPointerEnter={(e) =>
                setHover({ left: e.currentTarget.offsetLeft, width: e.currentTarget.offsetWidth })
              }
              className={cx(
                "relative z-10 rounded-full px-4 py-1.5 transition-colors",
                active === s.id ? "text-fg" : "text-muted hover:text-fg",
              )}
            >
              {s.label}
            </SectionLink>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle
            initial={theme}
            className={cx("max-sm:hidden", pill && "hidden lg:inline-flex")}
          />
          {signedIn ? (
            <>
              <ButtonLink href="/dashboard" size="sm" className="max-sm:hidden">
                Dashboard <ArrowRight />
              </ButtonLink>
              <Suspense>
                <UserMenu />
              </Suspense>
            </>
          ) : (
            <ButtonLink href="/signin" size="sm" className="max-sm:hidden">
              Get started
            </ButtonLink>
          )}
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
            className="group relative z-[60] flex h-8 items-center md:hidden gap-2 rounded-full border border-line-strong bg-raised px-3 text-xs font-medium transition-colors hover:bg-wash-strong"
          >
            <span className="relative block h-2.5 w-3.5" aria-hidden>
              <span
                className={cx(
                  "absolute left-0 h-[1.5px] w-full rounded bg-fg transition-transform duration-300 ease-out-expo",
                  open ? "top-1 rotate-45" : "top-0",
                )}
              />
              <span
                className={cx(
                  "absolute left-0 h-[1.5px] w-full rounded bg-fg transition-transform duration-300 ease-out-expo",
                  open ? "top-1 -rotate-45" : "top-2",
                )}
              />
            </span>
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <m.div
            ref={cardRef}
            id="site-menu"
            role="dialog"
            aria-label="Site menu"
            initial={{ opacity: 0, scale: 0.92, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -8, transition: { duration: 0.18 } }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            className={cx(
              "absolute top-[4.75rem] right-3 w-[min(22rem,calc(100vw-1.5rem))] md:hidden origin-top-right rounded-[2rem] border border-line-strong bg-raised/85 p-6 shadow-[0_30px_80px_-24px_rgb(0_0_0/0.45)] backdrop-blur-2xl",
              pill
                ? "sm:right-[max(0.75rem,calc(50%-24rem))]"
                : "sm:right-[max(0.75rem,calc(50%-34rem))]",
            )}
          >
            <m.ul variants={list} initial="closed" animate="open" className="space-y-1">
              {SECTIONS.map((s, i) => (
                <MenuRow key={s.id} active={active === s.id}>
                  <SectionLink section={s.id} onClick={() => setOpen(false)}>
                    <RowContent n={i + 1} label={s.label} />
                  </SectionLink>
                </MenuRow>
              ))}
              <MenuRow>
                <Link href={account.href} onClick={() => setOpen(false)}>
                  <RowContent n={SECTIONS.length + 1} label={account.label} />
                </Link>
              </MenuRow>
              <m.li variants={item} className="pt-4">
                <div className="h-px bg-line" />
              </m.li>
              <m.li variants={item} className="flex items-center justify-between pt-3">
                <ThemeToggle initial={theme} />
                <span className="text-[11px] text-subtle">
                  © {new Date().getFullYear()} CareerPath
                </span>
              </m.li>
            </m.ul>
          </m.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function MenuRow({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return (
    <m.li
      variants={item}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className={cx(
        "rounded-2xl transition-colors [&>a]:flex [&>a]:items-center [&>a]:justify-between [&>a]:gap-3 [&>a]:rounded-2xl [&>a]:px-2 [&>a]:py-2 hover:bg-wash-strong",
        active && "bg-wash",
      )}
    >
      {children}
    </m.li>
  );
}

function RowContent({ n, label }: { n: number; label: string }) {
  return (
    <>
      <span className="flex items-start gap-2">
        <span className="mt-1 text-[10px] text-subtle tabular-nums">
          {String(n).padStart(2, "0")}
        </span>
        <span className="text-xl font-bold tracking-tight">{label}</span>
      </span>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-inverse text-inverse-fg transition-transform duration-300 ease-out-expo [a:hover_&]:translate-x-1">
        <ChevronRight className="size-3.5" aria-hidden />
      </span>
    </>
  );
}
