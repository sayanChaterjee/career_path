import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type GoogleIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
};

export interface GoogleClient {
  authorizationUrl(input: { state: string; codeChallenge: string; nonce: string }): string;
  exchange(code: string, codeVerifier: string, nonce: string): Promise<GoogleIdentity>;
}

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetch?: typeof fetch;
  keys?: JWTVerifyGetKey;
};

export function createGoogleClient({
  clientId,
  clientSecret,
  redirectUri,
  fetch: fetcher = fetch,
  keys = createRemoteJWKSet(new URL(JWKS_URL)),
}: GoogleConfig): GoogleClient {
  return {
    authorizationUrl({ state, codeChallenge, nonce }) {
      const url = new URL(AUTHORIZE_URL);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        prompt: "select_account",
      }).toString();
      return url.toString();
    },

    async exchange(code, codeVerifier, nonce) {
      const res = await fetcher(TOKEN_URL, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          code_verifier: codeVerifier,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
      const body = (await res.json()) as { id_token?: unknown };
      if (typeof body.id_token !== "string") throw new Error("no id_token in token response");

      const { payload } = await jwtVerify(body.id_token, keys, {
        issuer: ISSUERS,
        audience: clientId,
        algorithms: ["RS256"],
        clockTolerance: 30,
      });
      if (payload.nonce !== nonce) throw new Error("nonce mismatch");
      if (typeof payload.sub !== "string" || typeof payload.email !== "string") {
        throw new Error("id_token lacks sub or email");
      }
      return {
        sub: payload.sub,
        email: payload.email.toLowerCase(),
        emailVerified: payload.email_verified === true,
        name: typeof payload.name === "string" ? payload.name : null,
        picture: typeof payload.picture === "string" ? payload.picture : null,
      };
    },
  };
}
