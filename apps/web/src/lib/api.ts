import { ApiError } from "@careerpath/contracts";
import type { z } from "zod";

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Fetch from the API through the same-origin /api proxy and validate the
 * response with the shared Zod schema. Non-2xx bodies are parsed as ApiError.
 */
export async function apiGet<T extends z.ZodType>(
  path: string,
  schema: T,
  { okStatuses = [] as number[] } = {},
): Promise<z.infer<T>> {
  const res = await fetch(`/api${path}`, { headers: { accept: "application/json" } });
  const json: unknown = await res.json().catch(() => null);

  if (res.ok || okStatuses.includes(res.status)) return schema.parse(json);

  const parsed = ApiError.safeParse(json);
  if (parsed.success) {
    throw new ApiRequestError(res.status, parsed.data.error.code, parsed.data.error.message);
  }
  throw new ApiRequestError(res.status, "unreachable", `API answered ${res.status}`);
}
