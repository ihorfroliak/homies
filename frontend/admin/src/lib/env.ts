import "server-only";

/** Fail closed: in production a missing setting stops the first request, never a silent default. */
export function readEnv(source: Record<string, string | undefined> = process.env) {
  const production = source.NODE_ENV === "production" && source.HOMIES_WEB_ENV !== "development";
  const api = source.API_INTERNAL_URL ?? (production ? undefined : "http://127.0.0.1:8000");
  if (!api) throw new Error("API_INTERNAL_URL is required in production");
  const hops = Number(source.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(hops) || hops < 0) throw new Error("TRUST_PROXY_HOPS must be a non-negative integer");
  if (production && hops < 1) throw new Error("TRUST_PROXY_HOPS must be >= 1 in production (behind the ingress)");
  return { api: api.replace(/\/+$/, ""), hops };
}
