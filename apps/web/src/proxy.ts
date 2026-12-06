import { NextResponse, type NextRequest } from "next/server";

const apiUrl = process.env.API_INTERNAL_URL ?? "http://localhost:4000";

export function proxy(request: NextRequest) {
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

export const config = { matcher: "/api/:path*" };
