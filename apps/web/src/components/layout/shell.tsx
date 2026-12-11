import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

export const SESSION_COOKIES = ["__Host-cp_session", "cp_session"];

export async function isSignedIn() {
  const jar = await cookies();
  return SESSION_COOKIES.some((name) => jar.has(name));
}

export async function currentTheme() {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export function Page({ children, width = "max-w-6xl" }: { children: ReactNode; width?: string }) {
  return (
    <main className={`mx-auto w-full flex-1 px-5 py-10 sm:px-8 sm:py-14 ${width}`}>{children}</main>
  );
}
