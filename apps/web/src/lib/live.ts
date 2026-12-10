"use client";

import {
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";

type LiveOptions<T, K extends QueryKey> = UseQueryOptions<T, Error, T, K> & {
  events: string;
  isDone: (value: T) => boolean;
};

export function useLiveQuery<T, K extends QueryKey>({
  events,
  isDone,
  ...options
}: LiveOptions<T, K>) {
  const client = useQueryClient();
  const [polling, setPolling] = useState(false);
  const query = useQuery({
    ...options,
    refetchInterval: (q) => {
      const data = q.state.data;
      if (polling && !(data !== undefined && isDone(data))) return 3_000;
      const base = options.refetchInterval;
      return typeof base === "function" ? base(q) : (base ?? false);
    },
  });
  const loaded = query.data !== undefined;
  const done = query.data !== undefined && isDone(query.data);
  const key = JSON.stringify(options.queryKey);

  useEffect(() => {
    if (done || !loaded || typeof EventSource === "undefined") return;
    const queryKey = JSON.parse(key) as QueryKey;
    const source = new EventSource(`/api${events}`);
    const refresh = () => void client.invalidateQueries({ queryKey, exact: true });
    source.addEventListener("status", refresh);
    source.addEventListener("deleted", refresh);
    source.onerror = () => {
      source.close();
      setPolling(true);
    };
    return () => source.close();
  }, [client, events, key, done, loaded]);

  return query;
}
