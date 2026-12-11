"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ComponentProps, type MouseEvent } from "react";

const NAV_OFFSET = -72;
let lenis: Lenis | null = null;

export function scrollToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return false;
  if (lenis) lenis.scrollTo(target, { offset: NAV_OFFSET, duration: 1.4 });
  else target.scrollIntoView({ behavior: "smooth" });
  history.replaceState(null, "", `#${id}`);
  return true;
}

export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const instance = new Lenis({ autoRaf: true, lerp: 0.09, wheelMultiplier: 1 });
    lenis = instance;
    const hash = location.hash.slice(1);
    if (hash) requestAnimationFrame(() => scrollToSection(hash));
    return () => {
      instance.destroy();
      if (lenis === instance) lenis = null;
    };
  }, []);
  return null;
}

export function SectionLink({
  section,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { section: string }) {
  const pathname = usePathname();
  return (
    <Link
      href={`/#${section}`}
      scroll={false}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (pathname === "/" && scrollToSection(section)) e.preventDefault();
      }}
      {...props}
    />
  );
}
