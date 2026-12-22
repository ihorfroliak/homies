import { cookies } from "next/headers";

import { backendFetch } from "@/server/backend";
import { readCapped } from "@/server/body";
import { currentContext } from "@/server/bff";
import { checkCsrf } from "@/server/csrf";
import { serverEnv } from "@/server/env";
import { writeSession, type TokenPair } from "@/server/session";

export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };
const FIELDS = { start: ["email", "phone"], confirm: ["email", "phone", "code", "full_name"] } as const;

/**
 * Sign in or up with a one-time code (AUTH-001): `start` asks for one, `confirm`
 * trades it for a session. Tokens go to httpOnly cookies, never to the page.
 */
export async function POST(request: Request, { params }: { params: Promise<{ step: string }> }): Promise<Response> {
  const { step } = await params;
  if (step !== "start" && step !== "confirm") return Response.json({ detail: "Not found" }, { status: 404, headers: noStore });
  if (!checkCsrf("POST", request.headers, serverEnv().publicOrigin).ok) return Response.json({ detail: "Cross-site request refused" }, { status: 403, headers: noStore });
  const raw = await readCapped(request, 4096);
  if (raw === null) return Response.json({ detail: "Request too large" }, { status: 413, headers: noStore });
  const body: Record<string, string> = {};
  try {
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown>;
    for (const field of FIELDS[step]) {
      const value = parsed[field];
      if (value === undefined) continue;
      if (typeof value !== "string") throw new Error("not a string");
      body[field] = value;
    }
  } catch {
    return Response.json({ detail: "Invalid body" }, { status: 422, headers: noStore });
  }
  const ctx = await currentContext();
  let upstream: Response;
  try {
    upstream = await backendFetch(`/v1/auth/code/${step}`, { method: "POST", ctx: { clientIp: ctx.clientIp, requestId: ctx.requestId }, body: JSON.stringify(body), contentType: "application/json" });
  } catch {
    return Response.json({ detail: "Upstream unavailable" }, { status: 502, headers: noStore });
  }
  if (step === "start" || !upstream.ok) {
    const headers = new Headers({ ...noStore, "content-type": "application/json" });
    const retry = upstream.headers.get("retry-after");
    if (retry) headers.set("retry-after", retry);
    return new Response(upstream.body, { status: upstream.status, headers });
  }
  const { created, ...tokens } = (await upstream.json()) as TokenPair & { created: boolean };
  writeSession(await cookies(), tokens);
  return Response.json({ authenticated: true, created }, { headers: noStore });
}
