import { APICallError, RetryError } from "ai";

export function providerError(caught: unknown): APICallError | undefined {
  const err = RetryError.isInstance(caught) ? caught.lastError : caught;
  return APICallError.isInstance(err) ? err : undefined;
}

export function rateLimitWait(caught: unknown): number | null {
  const err = providerError(caught);
  if (!err || err.statusCode !== 429) return null;
  const header = err.responseHeaders?.["retry-after"];
  if (header && !Number.isNaN(Number(header))) return Number(header) * 1000;
  const text = `${err.message} ${err.responseBody ?? ""}`;
  const m = /try again in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?(?:([\d.]+)ms)?/i.exec(text);
  if (m && (m[1] || m[2] || m[3] || m[4]))
    return (
      Number(m[1] ?? 0) * 3_600_000 +
      Number(m[2] ?? 0) * 60_000 +
      Number(m[3] ?? 0) * 1000 +
      Number(m[4] ?? 0)
    );
  const delay = /"retryDelay":\s*"([\d.]+)s"/.exec(text);
  if (delay) return Number(delay[1]) * 1000;
  return 5_000;
}

export function isTooLarge(caught: unknown): boolean {
  const err = providerError(caught);
  return !!err && (err.statusCode === 413 || /request too large/i.test(err.message));
}

export function isUnavailable(caught: unknown): boolean {
  const err = providerError(caught) ?? caught;
  if (APICallError.isInstance(err)) return (err.statusCode ?? 0) >= 500;
  return (
    err instanceof Error &&
    /timeout|timed out|ECONNRESET|ECONNREFUSED|ETIMEDOUT|fetch failed|aborted/i.test(err.message)
  );
}
