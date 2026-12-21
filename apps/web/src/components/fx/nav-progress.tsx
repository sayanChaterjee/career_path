"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

export const NAVIGATE_EVENT = "cp:navigate";

export const startNavigation = () => window.dispatchEvent(new Event(NAVIGATE_EVENT));

function leavesPage(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download"))
    return false;
  const to = new URL(link.href, location.href);
  if (to.origin !== location.origin) return false;
  return to.pathname !== location.pathname || to.search !== location.search;
}

export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [at, setAt] = useState(`${pathname}?${search}`);

  if (at !== `${pathname}?${search}`) {
    setAt(`${pathname}?${search}`);
    if (state === "busy") setState("done");
  }

  useEffect(() => {
    const start = () => setState("busy");
    const onClick = (e: MouseEvent) => leavesPage(e) && start();
    document.addEventListener("click", onClick, true);
    window.addEventListener(NAVIGATE_EVENT, start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(NAVIGATE_EVENT, start);
    };
  }, []);

  useEffect(() => {
    if (state !== "done") return;
    const id = setTimeout(() => setState("idle"), 350);
    return () => clearTimeout(id);
  }, [state]);

  if (state === "idle") return null;
  return (
    <div
      aria-hidden
      data-state={state}
      className="nav-progress pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-field"
    />
  );
}
