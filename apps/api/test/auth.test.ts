import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWK } from "jose";
import { describe, expect, it } from "vitest";
import { safeNext } from "../src/modules/auth/auth.router";
import { createGoogleClient } from "../src/modules/auth/google";

const CLIENT_ID = "client-123.apps.googleusercontent.com";

async function setup() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const sign = (claims: Record<string, unknown>, key = privateKey) =>
    new SignJWT({ email: "Ada@Example.com", email_verified: true, nonce: "n1", ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer((claims.iss as string) ?? "https://accounts.google.com")
      .setAudience((claims.aud as string) ?? CLIENT_ID)
      .setSubject("sub-1")
      .setIssuedAt()
      .setExpirationTime((claims.exp as string) ?? "5m")
      .sign(key);
  let sent: URLSearchParams | undefined;
  const client = (idToken: string, status = 200) =>
    createGoogleClient({
      clientId: CLIENT_ID,
      clientSecret: "secret-secret",
      redirectUri: "https://app.example/api/auth/google/callback",
      keys,
      fetch: (async (_url: string, init: RequestInit) => {
        sent = init.body as URLSearchParams;
        return new Response(JSON.stringify({ id_token: idToken }), { status });
      }) as typeof fetch,
    });
  return { sign, client, sent: () => sent };
}

describe("Google client", () => {
  it("builds an authorization URL with PKCE, state and nonce", async () => {
    const { client } = await setup();
    const url = new URL(
      client("x").authorizationUrl({ state: "s", codeChallenge: "c", nonce: "n" }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENT_ID,
      response_type: "code",
      scope: "openid email profile",
      state: "s",
      nonce: "n",
      code_challenge: "c",
      code_challenge_method: "S256",
      redirect_uri: "https://app.example/api/auth/google/callback",
    });
  });

  it("verifies the ID token and returns the identity", async () => {
    const { sign, client, sent } = await setup();
    const identity = await client(await sign({ name: "Ada" })).exchange("code-1", "ver-1", "n1");
    expect(identity).toEqual({
      sub: "sub-1",
      email: "ada@example.com",
      emailVerified: true,
      name: "Ada",
      picture: null,
    });
    expect(sent()?.get("code_verifier")).toBe("ver-1");
    expect(sent()?.get("code")).toBe("code-1");
  });

  it("rejects tokens for another client, issuer or nonce, forged, expired or refused", async () => {
    const { sign, client } = await setup();
    const other = await generateKeyPair("RS256");
    const cases = [
      client(await sign({ aud: "someone-else" })),
      client(await sign({ iss: "https://evil.example" })),
      client(await sign({ nonce: "other" })),
      client(await sign({}, other.privateKey)),
      client(await sign({ exp: "-10m" })),
      client(await sign({}), 400),
    ];
    for (const c of cases) await expect(c.exchange("code", "ver", "n1")).rejects.toThrow();
  });
});

describe("safeNext", () => {
  it("keeps same-site paths and drops everything else", () => {
    expect(safeNext("/resumes/1?from=x")).toBe("/resumes/1?from=x");
    for (const bad of [
      "//evil.example",
      "/\\evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "/api/auth/logout",
      "/signin",
      "/a b",
      undefined,
      ["/x"],
      `/${"a".repeat(600)}`,
    ]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});
