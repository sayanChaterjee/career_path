"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { ScanBar } from "./mark";

export function WorkingTitle({ children }: { children: string }) {
  return <span className="reading">{children}</span>;
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  if (now === null) return null;
  const seconds = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  if (seconds >= 600) return null;
  return (
    <span aria-hidden className="shrink-0 text-[15px] text-subtle tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

export function Working({
  title,
  detail,
  current,
  since,
}: {
  title: string;
  detail: string;
  current: string;
  since?: string | undefined;
}) {
  const [seen, setSeen] = useState([current]);
  if (!seen.includes(current)) setSeen([...seen, current]);

  return (
    <div className="now-rise">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-lg font-medium">
          <WorkingTitle>{title}</WorkingTitle>
        </p>
        {since && <Elapsed since={since} />}
      </div>
      <p className="mt-1.5 text-[15px] text-muted">{detail}</p>
      <p role="status" className="sr-only">
        {title}. {current}
      </p>
      <ol aria-hidden className="mt-4 border-b border-line">
        {seen.map((s) => (
          <li
            key={s}
            className="now-rise flex min-h-11 items-center justify-between gap-4 border-t border-line py-2"
          >
            <span className={s === current ? "font-medium" : "text-muted"}>{s}</span>
            {s === current ? (
              <ScanBar className="w-12 shrink-0" />
            ) : (
              <Check className="size-[18px] shrink-0 text-subtle" strokeWidth={1.75} />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
