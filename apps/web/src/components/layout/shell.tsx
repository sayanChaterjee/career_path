import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Logo } from "./logo";
import { UserMenu } from "./user-menu";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/60 backdrop-blur-xl supports-[backdrop-filter]:bg-ink/40">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <Suspense>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-xs text-subtle sm:flex-row sm:px-8">
        <p>Skills data from ESCO, O*NET, Wikidata and Stack Overflow.</p>
        <nav className="flex gap-5">
          <Link href="/status" className="transition-colors hover:text-fg">
            Status
          </Link>
          <Link href="/account" className="transition-colors hover:text-fg">
            Account
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export function Page({ children, width = "max-w-6xl" }: { children: ReactNode; width?: string }) {
  return (
    <main className={`mx-auto w-full flex-1 px-5 py-10 sm:px-8 sm:py-14 ${width}`}>{children}</main>
  );
}
