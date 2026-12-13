import { ApiError } from "@careerpath/contracts";
import type { z } from "zod";
import { tracked } from "./slow";

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function toSignIn() {
  if (typeof window === "undefined" || window.location.pathname === "/signin") return;
  const here = window.location.pathname + window.location.search;
  const next = here === "/" ? "" : `?next=${encodeURIComponent(here)}`;
  window.location.href = new URL(`/signin${next}`, window.location.origin).href;
}

async function parse<T extends z.ZodType>(
  res: Response,
  schema: T,
  okStatuses: number[],
): Promise<z.infer<T>> {
  if (res.status === 401) toSignIn();
  const json: unknown = await res.json().catch(() => null);
  if (res.ok || okStatuses.includes(res.status)) return schema.parse(json);
  const parsed = ApiError.safeParse(json);
  if (parsed.success) {
    throw new ApiRequestError(res.status, parsed.data.error.code, parsed.data.error.message);
  }
  throw new ApiRequestError(res.status, "unreachable", `The server answered ${res.status}`);
}

export async function apiGet<T extends z.ZodType>(
  path: string,
  schema: T,
  { okStatuses = [] as number[], signal }: { okStatuses?: number[]; signal?: AbortSignal } = {},
): Promise<z.infer<T>> {
  const res = await tracked(
    fetch(`/api${path}`, { headers: { accept: "application/json" }, cache: "no-store", signal }),
  );
  return parse(res, schema, okStatuses);
}

export async function apiSend<T extends z.ZodType>(
  method: "POST" | "DELETE",
  path: string,
  schema: T,
  body?: FormData | object,
): Promise<z.infer<T>> {
  const init: RequestInit = { method, headers: { accept: "application/json" } };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { ...init.headers, "content-type": "application/json" };
  }
  const res = await tracked(fetch(`/api${path}`, init));
  return parse(res, schema, []);
}

export function retryable(err: unknown): boolean {
  if (err instanceof ApiRequestError)
    return err.status !== 401 && (err.status >= 500 || err.code === "unreachable");
  return !(err instanceof Error && err.name === "AbortError");
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError && err.status === 401) return "Signing you in again…";
  if (err instanceof ApiRequestError) return err.message;
  if (err instanceof Error && err.name === "ZodError")
    return "The server sent an answer this page does not understand. Try reloading.";
  if (err instanceof Error && err.name === "AbortError") return "Cancelled";
  return "Could not reach the server. It may be waking up; try again in a minute.";
}
