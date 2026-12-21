"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { LazyMotion, MotionConfig } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { createQueryClient } from "@/lib/query-client";
import { SERVERS_READY_EVENT } from "@/lib/servers";

const features = () => import("@/lib/motion-features").then((mod) => mod.default);

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  useEffect(() => {
    const retry = () => void client.refetchQueries({ type: "active" });
    window.addEventListener(SERVERS_READY_EVENT, retry);
    return () => window.removeEventListener(SERVERS_READY_EVENT, retry);
  }, [client]);
  return (
    <QueryClientProvider client={client}>
      <LazyMotion features={features} strict>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  );
}
