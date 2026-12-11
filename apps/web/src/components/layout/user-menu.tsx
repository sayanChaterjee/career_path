"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, House, LayoutDashboard, LogOut, Plus, UserRound } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buttonStyles } from "@/components/ui/button";
import { useSignOut } from "@/lib/mutations";
import { queries } from "@/lib/queries";

export function Avatar({ name, size = "size-8" }: { name: string; size?: string }) {
  const initial = name.trim()[0]?.toUpperCase() ?? "?";
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full p-px ${size}`}
    >
      <span
        aria-hidden
        className="absolute inset-0 rounded-full bg-linear-to-br from-brand via-brand-2 to-brand-3 opacity-80"
      />
      <span className="relative flex size-full items-center justify-center overflow-hidden rounded-full bg-elevated text-xs font-semibold">
        {initial}
      </span>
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
      {pathname !== "/dashboard" && (
        <Link
          href="/dashboard"
          className={buttonStyles({
            variant: "ghost",
            size: "sm",
            className: "max-sm:hidden",
          })}
        >
          <Plus /> New resume
        </Link>
      )}
      <div className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Account menu"
          onClick={() => setOpen(!open)}
          className="rounded-full transition-transform active:scale-95"
        >
          <Avatar name={name} />
        </button>
        <AnimatePresence>
          {open && (
            <m.div
              role="menu"
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute top-11 right-0 z-50 w-64 origin-top-right overflow-hidden rounded-2xl border border-line-strong bg-raised p-1.5 shadow-[0_24px_60px_-16px_rgb(0_0_0/0.35)]"
            >
              <div className="px-3 py-2.5">
                <p className="truncate text-sm font-medium">{user.name ?? "Signed in"}</p>
                <p className="truncate text-xs text-subtle">{user.email}</p>
              </div>
              <div className="my-1 h-px bg-line" />
              <MenuLink href="/dashboard" icon={<LayoutDashboard />}>
                Dashboard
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
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-wash-strong hover:text-fg [&>svg]:size-4"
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
      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-wash-strong hover:text-fg [&>svg]:size-4"
    >
      {icon}
      {children}
    </Link>
  );
}
