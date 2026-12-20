"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, House, LayoutDashboard, LogOut, UserRound } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSignOut } from "@/lib/mutations";
import { queries } from "@/lib/queries";

export function Avatar({ name, size = "size-10" }: { name: string; size?: string }) {
  const initial = name.trim()[0]?.toUpperCase() ?? "?";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-elevated text-sm font-semibold ${size}`}
    >
      {initial}
    </span>
  );
}

export function UserMenu() {
  const pathname = usePathname();
  const signedOut = pathname === "/signin";
  const me = useQuery({ ...queries.me(), enabled: !signedOut });
  const signOut = useSignOut();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (value: boolean) => setOpenAt(value ? pathname : null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenAt(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (signedOut || !me.data) return null;
  const { user } = me.data;
  const name = user.name ?? user.email;

  return (
    <div ref={root} className="flex items-center gap-2">
      <div className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Account menu"
          onClick={() => setOpen(!open)}
          className="flex size-11 items-center justify-center rounded-full transition-transform active:scale-95"
        >
          <Avatar name={name} />
        </button>
        <AnimatePresence>
          {open && (
            <m.div
              role="menu"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute top-12 right-0 z-50 w-64 overflow-hidden rounded-xl border border-line bg-raised p-1.5 shadow-[0_8px_24px_rgb(0_0_0/0.12)]"
            >
              <div className="px-3 py-2.5">
                <p className="truncate text-base font-medium">{user.name ?? "Signed in"}</p>
                <p className="truncate text-[15px] text-subtle">{user.email}</p>
              </div>
              <div className="my-1 h-px bg-line" />
              <MenuLink href="/dashboard" icon={<LayoutDashboard />}>
                Resumes
              </MenuLink>
              <MenuLink href="/" icon={<House />}>
                Home page
              </MenuLink>
              <div className="my-1 h-px bg-line" />
              <MenuLink href="/account" icon={<UserRound />}>
                Account
              </MenuLink>
              <MenuLink href="/status" icon={<Activity />}>
                System status
              </MenuLink>
              <div className="my-1 h-px bg-line" />
              <button
                type="button"
                role="menuitem"
                disabled={signOut.isPending}
                onClick={() => signOut.mutate()}
                className="flex w-full items-center min-h-11 gap-2.5 rounded-lg px-3 text-[15px] text-muted transition-colors hover:bg-elevated hover:text-fg [&>svg]:size-[18px] [&>svg]:stroke-[1.75]"
              >
                <LogOut /> {signOut.isPending ? "Signing out…" : "Sign out"}
              </button>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function MenuLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      className="flex items-center min-h-11 gap-2.5 rounded-lg px-3 text-[15px] text-muted transition-colors hover:bg-elevated hover:text-fg [&>svg]:size-[18px] [&>svg]:stroke-[1.75]"
    >
      {icon}
      {children}
    </Link>
  );
}
