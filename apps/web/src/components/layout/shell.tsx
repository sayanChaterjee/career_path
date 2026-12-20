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

export const WIDTH = "mx-auto w-full max-w-[76rem] px-5 sm:px-8";

export function Page({ children }: { children: ReactNode }) {
  return <main className={`${WIDTH} flex-1 pt-6 pb-24`}>{children}</main>;
}
