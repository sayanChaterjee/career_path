import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { createTurnstile } from "../src/modules/auth/turnstile";

const logger = pino({ level: "silent" });

function answering(body: unknown, status = 200) {
  const calls: URLSearchParams[] = [];
  const fetch = (async (_url: string, init: RequestInit) => {
    calls.push(init.body as URLSearchParams);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

describe("createTurnstile", () => {
  it("passes a token Cloudflare accepts and sends the secret and client IP", async () => {
    const { fetch, calls } = answering({ success: true, action: "signin" });
    const check = createTurnstile({ secret: "s3cret", logger, fetch });
    expect(await check("token", "203.0.113.9")).toBe(true);
    expect(calls[0]!.get("secret")).toBe("s3cret");
    expect(calls[0]!.get("remoteip")).toBe("203.0.113.9");
  });

  it("refuses missing, oversized, rejected and wrong-action tokens", async () => {
    const ok = createTurnstile({ secret: "s", logger, fetch: answering({ success: true }).fetch });
    expect(await ok(undefined, "ip")).toBe(false);
    expect(await ok("x".repeat(3000), "ip")).toBe(false);
    const no = createTurnstile({ secret: "s", logger, fetch: answering({ success: false }).fetch });
    expect(await no("token", "ip")).toBe(false);
    const other = createTurnstile({
      secret: "s",
      logger,
      fetch: answering({ success: true, action: "upload" }).fetch,
    });
    expect(await other("token", "ip")).toBe(false);
  });

  it("lets sign-in through when Cloudflare itself is unreachable", async () => {
    const down = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await createTurnstile({ secret: "s", logger, fetch: down })("token", "ip")).toBe(true);
    const broken = answering({}, 503).fetch;
    expect(await createTurnstile({ secret: "s", logger, fetch: broken })("token", "ip")).toBe(true);
  });
});
