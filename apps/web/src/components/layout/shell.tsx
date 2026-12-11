import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

export const SESSION_COOKIES = ["__Host-cp_session", "cp_session"];

export async function isSignedIn() {
  const jar = await cookies();
  return SESSION_COOKIES.some((name) => jar.has(name));
}

export async function currentTheme() {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function Header() {
  const theme = await currentTheme();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo href="/dashboard" />
        <div className="flex items-center gap-3">
          <ThemeToggle initial={theme} className="max-sm:hidden" />
          <Suspense>
            <UserMenu />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

export async function Footer() {
  const theme = await currentTheme();
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-xs text-subtle sm:flex-row sm:px-8">
        <p>© {new Date().getFullYear()} CareerPath</p>
        <div className="flex items-center gap-5">
          <nav className="flex gap-5">
            <Link href="/" className="transition-colors hover:text-fg">
              Home
            </Link>
            <Link href="/status" className="transition-colors hover:text-fg">
              Status
            </Link>
            <Link href="/account" className="transition-colors hover:text-fg">
              Account
            </Link>
          </nav>
          <ThemeToggle initial={theme} className="sm:hidden" />
        </div>
      </div>
    </footer>
  );
}

export function Page({ children, width = "max-w-6xl" }: { children: ReactNode; width?: string }) {
  return (
    <main className={`mx-auto w-full flex-1 px-5 py-10 sm:px-8 sm:py-14 ${width}`}>{children}</main>
  );
}
