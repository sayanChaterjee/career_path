import Link from "next/link";
import { SectionLink } from "@/components/fx/smooth-scroll";
import { currentTheme, isSignedIn, WIDTH } from "@/components/layout/shell";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import { NavBar } from "./nav-bar";

export async function SiteNav() {
  const [theme, signedIn] = await Promise.all([currentTheme(), isSignedIn()]);
  return <NavBar signedIn={signedIn} theme={theme} />;
}

export function ClosingCta({ start }: { start: string }) {
  return (
    <section className="mt-[5.5rem] bg-band text-[#f4f5f4] sm:mt-32">
      <div
        className={cx(
          WIDTH,
          "flex flex-wrap items-center justify-between gap-8 py-16 max-sm:justify-center max-sm:text-center sm:py-[5.5rem]",
        )}
      >
        <h2 className="max-w-[17ch] text-4xl leading-[1.06] tracking-[-0.025em] sm:text-[3.6rem]">
          See what your resume already proves
        </h2>
        <ButtonLink href={start} variant="field" className="focus-visible:outline-[#f4f5f4]">
          Get started
        </ButtonLink>
      </div>
    </section>
  );
}

const SECTIONS = [
  { section: "how", label: "How it works" },
  { section: "results", label: "Results" },
  { section: "features", label: "Features" },
];

export async function SiteFooter() {
  const [theme, signedIn] = await Promise.all([currentTheme(), isSignedIn()]);
  const pages = signedIn
    ? [
        { href: "/dashboard", label: "Resumes" },
        { href: "/account", label: "Account" },
        { href: "/status", label: "Status" },
      ]
    : [{ href: "/signin", label: "Sign in" }];
  const link = "inline-flex min-h-11 items-center transition-colors hover:text-fg";
  return (
    <footer className="border-t border-line">
      <div
        className={cx(
          WIDTH,
          "flex flex-col items-center gap-3 py-6 text-[15px] md:flex-row md:justify-between",
        )}
      >
        <Logo />
        <nav className="flex flex-wrap justify-center gap-x-6 text-muted">
          {SECTIONS.map((l) => (
            <SectionLink key={l.section} section={l.section} className={link}>
              {l.label}
            </SectionLink>
          ))}
          {pages.map((l) => (
            <Link key={l.href} href={l.href} className={link}>
              {l.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle initial={theme} />
      </div>
    </footer>
  );
}
