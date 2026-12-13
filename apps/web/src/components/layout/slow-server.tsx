"use client";

import { AnimatePresence, m } from "motion/react";
import { useSyncExternalStore } from "react";
import { Spinner } from "@/components/ui/feedback";
import { isSlow, notSlow, subscribeSlow } from "@/lib/slow";

export function SlowServerNotice() {
  const slow = useSyncExternalStore(subscribeSlow, isSlow, notSlow);
  return (
    <AnimatePresence>
      {slow && (
        <m.div
          role="status"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-full border border-line bg-elevated px-4 py-2.5 text-sm text-muted shadow-(--shadow-card)"
        >
          <Spinner className="text-brand" />
          <span>Waking the server up. After a quiet spell this can take up to a minute.</span>
        </m.div>
      )}
    </AnimatePresence>
  );
}
