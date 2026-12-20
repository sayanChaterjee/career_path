"use client";

import { useEffect, useRef } from "react";

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export function AnimatedNumber({
  value,
  suffix = "",
  className,
  duration = 900,
  digits = 0,
}: {
  value: number;
  suffix?: string;
  className?: string;
  duration?: number;
  digits?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const render = (v: number) => (el.textContent = `${v.toFixed(digits)}${suffix}`);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return void render(value);
    let frame = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        render(value * easeOutExpo(t));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      run();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, suffix, duration, digits]);

  return (
    <span ref={ref} className={className}>
      {`${value.toFixed(digits)}${suffix}`}
    </span>
  );
}
