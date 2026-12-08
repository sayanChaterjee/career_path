"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Me, type SessionUser } from "@careerpath/contracts";
import { signOut } from "./account";

export function UserMenu() {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const signedOut = pathname === "/signin";

  useEffect(() => {
    if (signedOut) return;
    const controller = new AbortController();
    fetch("/api/auth/me", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const parsed = res.ok ? Me.safeParse(await res.json()) : null;
        if (parsed?.success) setUser(parsed.data.user);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [signedOut]);

  if (signedOut || !user) return null;
  const initial = (user.name ?? user.email).trim()[0]?.toUpperCase() ?? "?";
  return (
    <div className="flex items-center gap-4 text-sm">
      <Link href="/" className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        New resume
      </Link>
      <Link
        href="/account"
        title={user.email}
        className="flex size-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
      >
        {initial}
      </Link>
      <button
        type="button"
        onClick={() => void signOut()}
        className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        Sign out
      </button>
    </div>
  );
}
