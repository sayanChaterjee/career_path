import { NextResponse, type NextRequest } from "next/server";

const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
const SESSION_COOKIES = ["__Host-cp_session", "cp_session"];
const PUBLIC_PAGES = new Set(["/", "/signin"]);

export function clientIp(headers: Headers, onVercel = Boolean(process.env.VERCEL)) {
  if (onVercel) return headers.get("x-real-ip")?.trim() || null;
  const hops = headers.get("x-forwarded-for")?.split(",") ?? [];
  return hops.at(-1)?.trim() || null;
}

function forward(request: NextRequest) {
  const target = new URL(
    request.nextUrl.pathname.replace(/^\/api/, "") + request.nextUrl.search,
    apiUrl,
  );
  const headers = new Headers(request.headers);
  headers.delete("x-internal-key");
  headers.delete("x-client-ip");
  const key = process.env.INTERNAL_API_KEY;
  if (key) headers.set("x-internal-key", key);
  const ip = clientIp(request.headers);
  if (ip) headers.set("x-client-ip", ip);
  return NextResponse.rewrite(target, { request: { headers } });
}

export function contentSecurityPolicy(nonce: string, dev = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    ...(dev
      ? ["style-src 'self' 'unsafe-inline'"]
      : [`style-src-elem 'self' 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'"]),
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-src https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

function page(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/api" || pathname.startsWith("/api/")) return forward(request);
  if (PUBLIC_PAGES.has(pathname)) return page(request);
  if (SESSION_COOKIES.some((name) => request.cookies.has(name))) return page(request);
  const signin = new URL("/signin", request.url);
  signin.searchParams.set("next", pathname + search);
  return NextResponse.redirect(signin);
}

export const config = {
  matcher: ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico|.*\\.[a-z0-9]+$).*)"],
};
