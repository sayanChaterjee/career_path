import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SectionLink } from "@/components/fx/smooth-scroll";
import { currentTheme, isSignedIn } from "@/components/layout/shell";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { NavBar } from "./nav-bar";
import { ScreenWall } from "./screen-wall";

export async function SiteNav() {
  const [theme, signedIn] = await Promise.all([currentTheme(), isSignedIn()]);
  return <NavBar signedIn={signedIn} theme={theme} />;
}

export function ClosingCta({ start }: { start: string }) {
  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-24 sm:px-8">
      <div className="relative isolate overflow-hidden rounded-3xl bg-inverse px-6 py-16 text-center text-inverse-fg sm:px-12 sm:py-24">
        <div className="scheme-flip absolute inset-0 -z-10 [color-scheme:dark] dark:[color-scheme:light]">
          <ScreenWall className="opacity-60 blur-[1.5px]" />
        </div>
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_50%_55%_at_50%_50%,var(--inverse)_30%,transparent_85%)]"
        />
        <div
          aria-hidden
          className="absolute -top-24 left-1/2 -z-10 h-72 w-[40rem] -translate-x-1/2 rounded-full bg-brand/40 blur-3xl"
        />
        <h2 className="mx-auto max-w-2xl text-4xl leading-[1.05] font-bold tracking-[-0.02em] text-balance sm:text-6xl">
          See where your resume can take you.
        </h2>
        <p className="mx-auto mt-5 max-w-md text-base opacity-70 sm:text-lg">
          Upload a PDF and get your skills, your gap and a plan in minutes.
        </p>
        <ButtonLink href={start} variant="contrast" size="lg" className="mt-9">
          Get started <ArrowRight />
        </ButtonLink>
      </div>
    </section>
  );
}

export async function SiteFooter() {
  const [theme, signedIn] = await Promise.all([currentTheme(), isSignedIn()]);
  const sections = [
    { section: "how", label: "How it works" },
    { section: "results", label: "Results" },
    { section: "features", label: "Features" },
  ];
  const pages = signedIn
    ? [
        { href: "/dashboard", label: "Dashboard" },
        { href: "/account", label: "Account" },
        { href: "/status", label: "Status" },
      ]
    : [{ href: "/signin", label: "Sign in" }];
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-5 py-10 text-center text-sm sm:flex-row sm:justify-between sm:px-8 sm:text-left">
        <Logo />
        <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-muted">
          {sections.map((l) => (
            <SectionLink key={l.section} section={l.section} className="hover:text-fg">
              {l.label}
            </SectionLink>
          ))}
          {pages.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-fg">
              {l.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle initial={theme} />
      </div>
    </footer>
  );
}
