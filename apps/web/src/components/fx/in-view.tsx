"use client";

import type { ComponentProps } from "react";

function watch(el: HTMLElement | null) {
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.dataset.seen = "wait";
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      el.dataset.seen = "in";
      observer.disconnect();
    },
    { threshold: 0.05 },
  );
  observer.observe(el);
  return () => observer.disconnect();
}

export function InView(props: ComponentProps<"div">) {
  return <div ref={watch} {...props} />;
}
