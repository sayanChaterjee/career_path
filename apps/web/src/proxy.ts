import { NextResponse, type NextRequest } from "next/server";

const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";
const SESSION_COOKIES = ["__Host-cp_session", "cp_session"];
const PUBLIC_PAGES = new Set(["/signin"]);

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
  const ip =
    request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0];
  if (ip) headers.set("x-client-ip", ip.trim());
  return NextResponse.rewrite(target, { request: { headers } });
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/api" || pathname.startsWith("/api/")) return forward(request);
  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next();
  if (SESSION_COOKIES.some((name) => request.cookies.has(name))) return NextResponse.next();
  const signin = new URL("/signin", request.url);
  if (pathname !== "/") signin.searchParams.set("next", pathname + search);
  return NextResponse.redirect(signin);
}

export const config = {
  matcher: ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico|.*\\.[a-z0-9]+$).*)"],
};
