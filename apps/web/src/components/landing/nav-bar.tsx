"use client";

import { Menu, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { SectionLink } from "@/components/fx/smooth-scroll";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import type { Theme } from "@/lib/theme";

const SECTIONS = [
  { id: "how", label: "How it works" },
  { id: "results", label: "Results" },
  { id: "features", label: "Features" },
] as const;

const PAGES = [
  { href: "/dashboard", label: "Resumes" },
  { href: "/account", label: "Account" },
] as const;

const LINK =
  "inline-flex min-h-11 items-center px-3 text-[15px] transition-colors hover:text-fg aria-[current]:font-medium aria-[current]:text-fg";

export function NavBar({ signedIn, theme }: { signedIn: boolean; theme: Theme }) {
  const pathname = usePathname();
  const site = pathname === "/" || pathname === "/signin";
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !toggleRef.current?.contains(target))
        setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    menuRef.current?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-ink">
      <div className="mx-auto flex h-16 w-full max-w-[76rem] items-center justify-between gap-4 px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <nav aria-label="Main" className="hidden items-center text-muted md:flex">
            {site
              ? SECTIONS.map((s) => (
                  <SectionLink key={s.id} section={s.id} className={LINK}>
                    {s.label}
                  </SectionLink>
                ))
              : PAGES.map((p) => (
                  <Link
                    key={p.href}
                    href={p.href}
                    aria-current={
                      pathname === p.href ||
                      (p.href === "/dashboard" && pathname.startsWith("/resumes"))
                        ? "page"
                        : undefined
                    }
                    className={LINK}
                  >
                    {p.label}
                  </Link>
                ))}
          </nav>
          <ThemeToggle initial={theme} className="max-sm:hidden" />
          {signedIn ? (
            <>
              {site && (
                <ButtonLink
                  href="/dashboard"
                  size="sm"
                  variant="secondary"
                  className="max-sm:hidden"
                >
                  Your resumes
                </ButtonLink>
              )}
              <Suspense>
                <UserMenu />
              </Suspense>
            </>
          ) : (
            pathname !== "/signin" && (
              <ButtonLink href="/signin" size="sm" variant="secondary" className="max-sm:hidden">
                Sign in
              </ButtonLink>
            )
          )}
          {site && (
            <button
              ref={toggleRef}
              type="button"
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((o) => !o)}
              className="flex size-11 items-center justify-center rounded-lg border border-line-strong transition-colors hover:bg-elevated md:hidden"
            >
              {open ? (
                <X className="size-[18px]" strokeWidth={1.75} aria-hidden />
              ) : (
                <Menu className="size-[18px]" strokeWidth={1.75} aria-hidden />
              )}
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {site && open && (
          <m.div
            ref={menuRef}
            id="site-menu"
            role="dialog"
            aria-label="Site menu"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-0 top-full border-y border-line bg-raised px-5 pt-2 pb-5 shadow-[0_8px_24px_rgb(0_0_0/0.12)] md:hidden"
          >
            <ul>
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <SectionLink section={s.id} onClick={() => setOpen(false)} className={ROW}>
                    {s.label}
                  </SectionLink>
                </li>
              ))}
              <li>
                <Link
                  href={signedIn ? "/dashboard" : "/signin"}
                  onClick={() => setOpen(false)}
                  className={cx(ROW, "font-medium")}
                >
                  {signedIn ? "Your resumes" : "Sign in"}
                </Link>
              </li>
            </ul>
            <div className="flex justify-center pt-5">
              <ThemeToggle initial={theme} />
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </header>
  );
}

const ROW = "flex min-h-13 items-center border-b border-line text-lg";
