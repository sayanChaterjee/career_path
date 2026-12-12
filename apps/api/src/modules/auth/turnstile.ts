import type { Logger } from "pino";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;

export type HumanCheck = (token: string | undefined, ip: string) => Promise<boolean>;

export function createTurnstile({
  secret,
  logger,
  fetch: fetcher = fetch,
}: {
  secret: string;
  logger: Logger;
  fetch?: typeof fetch;
}): HumanCheck {
  return async (token, ip) => {
    if (!token || token.length > MAX_TOKEN_LENGTH) return false;
    let body: { success?: unknown; action?: unknown; "error-codes"?: unknown };
    try {
      const res = await fetcher(VERIFY_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret, response: token, remoteip: ip }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) throw new Error(`siteverify answered ${res.status}`);
      body = (await res.json()) as typeof body;
    } catch (err) {
      logger.warn(
        { err: (err as Error).message },
        "turnstile unreachable, letting sign-in through",
      );
      return true;
    }
    const passed = body.success === true && (body.action === undefined || body.action === "signin");
    if (!passed) logger.info({ codes: body["error-codes"] }, "turnstile check failed");
    return passed;
  };
}
