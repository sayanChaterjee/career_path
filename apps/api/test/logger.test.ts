import { describe, expect, it } from "vitest";
import { quietPath, requestSerializers } from "../src/lib/logger";

describe("request log lines", () => {
  it("keep only the id, method, path and status: no headers, IPs, cookies or query strings", () => {
    const req = {
      id: "r1",
      method: "GET",
      url: "/resumes/1?token=secret",
      headers: { cookie: "cp_session=x", "x-forwarded-for": "1.2.3.4", "user-agent": "ua" },
      remoteAddress: "::1",
    };
    expect(requestSerializers.req(req)).toEqual({ id: "r1", method: "GET", url: "/resumes/1" });
    expect(
      requestSerializers.res({ statusCode: 200, headers: { "set-cookie": "x" } } as never),
    ).toEqual({ statusCode: 200 });
  });

  it("skip the host's health probes", () => {
    expect(quietPath("/")).toBe(true);
    expect(quietPath("/health/live")).toBe(true);
    expect(quietPath("/resumes")).toBe(false);
  });
});

describe("validation errors", () => {
  it("name the field and the problem, not the schema", async () => {
    const { default: express } = await import("express");
    const { default: request } = await import("supertest");
    const { z } = await import("zod");
    const { errorHandler } = await import("../src/lib/errors");
    const app = express();
    app.post("/", express.json(), (req) => {
      z.object({ weeks: z.number().int().min(2).max(26) }).parse(req.body);
    });
    app.use(errorHandler);
    const res = await request(app).post("/").send({ weeks: 99 });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: "weeks", message: expect.any(String) }]);
  });
});
