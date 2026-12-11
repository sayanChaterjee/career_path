import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { currentTheme } from "@/components/layout/shell";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { ButtonLink } from "@/components/ui/button";

export async function SiteNav() {
  const theme = await currentTheme();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-7 text-sm text-muted md:flex">
          <Link href="/#how" className="transition-colors hover:text-fg">
            How it works
          </Link>
          <Link href="/#features" className="transition-colors hover:text-fg">
            Features
          </Link>
          <Link href="/#results" className="transition-colors hover:text-fg">
            Results
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle initial={theme} className="max-sm:hidden" />
          <ButtonLink href="/signin" variant="ghost" size="sm" className="max-sm:hidden">
            Sign in
          </ButtonLink>
          <ButtonLink href="/signin" size="sm">
            Get started
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}

export function ClosingCta() {
  return (
    <section className="mx-auto w-full max-w-6xl px-5 py-24 sm:px-8">
      <div className="relative overflow-hidden rounded-3xl bg-inverse px-6 py-16 text-center text-inverse-fg sm:px-12 sm:py-20">
        <h2 className="mx-auto max-w-2xl text-3xl leading-[1.1] font-semibold tracking-[-0.03em] text-balance sm:text-5xl">
          See where your resume can take you.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-base opacity-70">
          Sign in with Google, upload a PDF, and get your skills, your gap and a plan.
        </p>
        <ButtonLink
          href="/signin"
          size="lg"
          className="mt-8 bg-inverse-fg text-inverse hover:opacity-90"
        >
          Get started <ArrowRight />
        </ButtonLink>
      </div>
    </section>
  );
}

export async function SiteFooter() {
  const theme = await currentTheme();
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-12 text-sm sm:grid-cols-[1.5fr_1fr_1fr] sm:px-8">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-subtle">
            Skills data from ESCO, O*NET, Wikidata and Stack Overflow. Resume lines on this page are
            fictional.
          </p>
        </div>
        <nav className="flex flex-col gap-2 text-muted">
          <span className="text-xs font-medium tracking-[0.14em] text-subtle uppercase">
            Product
          </span>
          <Link href="/#how" className="hover:text-fg">
            How it works
          </Link>
          <Link href="/#features" className="hover:text-fg">
            Features
          </Link>
          <Link href="/signin" className="hover:text-fg">
            Sign in
          </Link>
        </nav>
        <div className="flex flex-col items-start gap-3">
          <span className="text-xs font-medium tracking-[0.14em] text-subtle uppercase">Theme</span>
          <ThemeToggle initial={theme} />
        </div>
      </div>
    </footer>
  );
}
