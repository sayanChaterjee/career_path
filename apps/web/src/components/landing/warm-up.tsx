"use client";

import { useEffect } from "react";

export function WarmUp() {
  useEffect(() => {
    fetch("/api/health/live", { cache: "no-store" }).catch(() => {});
  }, []);
  return null;
}
