"use client";

import { AnimatePresence, m } from "motion/react";
import { useSyncExternalStore } from "react";
import { Spinner } from "@/components/ui/feedback";
import { notSlow, slowKind, subscribeSlow } from "@/lib/slow";

export function SlowServerNotice() {
  const kind = useSyncExternalStore(subscribeSlow, slowKind, notSlow);
  return (
    <AnimatePresence>
      {kind && (
        <m.div
          role="status"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-lg border border-line bg-raised px-4 py-3 text-[15px] text-fg shadow-[0_8px_24px_rgb(0_0_0/0.12)]"
        >
          <Spinner />
          <span>
            {kind === "waking"
              ? "Waking the server up. After a quiet spell this can take up to a minute."
              : "Still working on it. This is taking longer than usual."}
          </span>
        </m.div>
      )}
    </AnimatePresence>
  );
}
