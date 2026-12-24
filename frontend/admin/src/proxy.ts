import { NextResponse, type NextRequest } from "next/server";

import { requestIdFrom } from "@web/server/request-id";
import { contentSecurityPolicy, staticSecurityHeaders } from "@web/server/security-headers";

/** Security headers for every answer, with a fresh CSP nonce. Never indexed, never cached. */
export function proxy(request: NextRequest): NextResponse {
  const development = process.env.NODE_ENV !== "production";
  const httpsOnly = !development && process.env.HOMIES_WEB_ENV !== "development";
  const nonce = btoa(crypto.randomUUID());
  const requestId = requestIdFrom(request.headers);
  const csp = contentSecurityPolicy({ nonce, development, httpsOnly, mapOrigins: [] });
  const forwarded = new Headers(request.headers);
  forwarded.set("x-nonce", nonce);
  forwarded.set("x-request-id", requestId);
  forwarded.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers: forwarded } });
  response.headers.set("content-security-policy", csp);
  response.headers.set("x-request-id", requestId);
  for (const [name, value] of Object.entries(staticSecurityHeaders(httpsOnly))) response.headers.set(name, value);
  // Addresses of these pages carry internal ids: they never leave as a referrer.
  response.headers.set("referrer-policy", "same-origin");
  response.headers.set("x-robots-tag", "noindex, nofollow");
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!_next/static/).*)"] };
