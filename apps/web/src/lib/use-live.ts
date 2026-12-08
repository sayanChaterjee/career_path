"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { apiGet, errorMessage, retryable } from "./api";

export type Live<T> = {
  data: T | null;
  error: string | null;
  reload: () => void;
};

export function useLive<S extends z.ZodType>(
  path: string | null,
  schema: S,
  isDone: (value: z.infer<S>) => boolean,
): Live<z.infer<S>> {
  const [data, setData] = useState<z.infer<S> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const doneRef = useRef(isDone);

  useEffect(() => {
    doneRef.current = isDone;
  });

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!path) return;
    let active = true;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    const controller = new AbortController();

    const stop = () => {
      source?.close();
      source = null;
      if (timer) clearInterval(timer);
      timer = null;
    };

    const fetchOnce = async () => {
      try {
        const value = await apiGet(path, schema, { signal: controller.signal });
        if (!active) return false;
        setData(value);
        setError(null);
        if (doneRef.current(value)) {
          stop();
          return true;
        }
      } catch (err) {
        if (active && !controller.signal.aborted) setError(errorMessage(err));
      }
      return false;
    };

    const poll = () => {
      if (timer) return;
      timer = setInterval(() => void fetchOnce(), 3000);
    };

    void fetchOnce().then((done) => {
      if (!active || done) return;
      if (typeof EventSource === "undefined") return poll();
      source = new EventSource(`/api${path}/events`);
      source.addEventListener("status", () => void fetchOnce());
      source.onerror = () => {
        source?.close();
        source = null;
        if (active) poll();
      };
    });

    return () => {
      active = false;
      controller.abort();
      stop();
    };
  }, [path, schema, version]);

  return { data, error, reload };
}

export function useFetch<S extends z.ZodType>(
  path: string | null,
  schema: S,
  version = 0,
): { data: z.infer<S> | null; error: string | null; loading: boolean } {
  const [state, setState] = useState<{
    path: string | null;
    version: number;
    data: z.infer<S> | null;
    error: string | null;
  }>({ path: null, version: -1, data: null, error: null });

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = (left: number) =>
      apiGet(path, schema, { signal: controller.signal })
        .then((data) => setState({ path, version, data, error: null }))
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (left > 0 && retryable(err)) timer = setTimeout(() => void attempt(left - 1), 4000);
          else setState({ path, version, data: null, error: errorMessage(err) });
        });
    void attempt(2);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, schema, version]);

  const samePath = state.path === path;
  return {
    data: samePath ? state.data : null,
    error: samePath ? state.error : null,
    loading: path !== null && (!samePath || state.version !== version),
  };
}
