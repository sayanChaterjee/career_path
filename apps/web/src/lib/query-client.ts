import { QueryClient } from "@tanstack/react-query";
import { ApiRequestError, retryable } from "./api";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failures, err) => failures < 2 && retryable(err),
        retryDelay: (attempt) => Math.min(2_000 * 2 ** attempt, 8_000),
      },
      mutations: {
        retry: (failures, err) =>
          failures < 1 && err instanceof ApiRequestError && err.status >= 502,
      },
    },
  });
}
