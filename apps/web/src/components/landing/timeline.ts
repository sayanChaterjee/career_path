"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export function useTimeline(duration: number, key: string | number = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref as RefObject<Element>, { amount: 0.35 });
  const reduced = useReducedMotion();
  const [run, setRun] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const progress = useRef(0);
  const seen = useRef({ key, run });

  useEffect(() => {
    if (seen.current.key !== key || seen.current.run !== run) {
      seen.current = { key, run };
      progress.current = 0;
    }
    if (reduced || !inView || progress.current >= duration) return;
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      progress.current = Math.min(duration, progress.current + (last === null ? 0 : now - last));
      last = now;
      setElapsed(progress.current);
      if (progress.current < duration) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, reduced, duration, run, key]);

  const replay = useCallback(() => {
    setElapsed(0);
    setRun((r) => r + 1);
  }, []);
  const shown = reduced ? duration : elapsed;
  return { ref, elapsed: shown, replay, finished: shown >= duration };
}

export function at(elapsed: number, start: number, length = 400) {
  return Math.max(0, Math.min(1, (elapsed - start) / length));
}
