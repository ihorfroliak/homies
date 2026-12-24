import "server-only";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import type { components } from "@web/api/schema";
import { clientIp } from "@web/server/client-ip";
import { fetchWithin } from "@web/server/deadline";
import { requestIdFrom } from "@web/server/request-id";

import { readEnv } from "./env";

export type Schema<K extends keyof components["schemas"]> = components["schemas"][K];

/** Its own name: on localhost cookies are shared between ports, so the public web must not overwrite it. */
export const SESSION_COOKIE = "__Host-hm_admin";
const TIMEOUT_MS = 10_000;

export class AdminError extends Error {
  constructor(readonly status: number, readonly detail: string) { super(`${status}`); }
}

export async function backend(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<Response> {
  const { api, hops } = readEnv();
  const incoming = await headers();
  const out = new Headers({ accept: "application/json", "x-request-id": requestIdFrom(incoming) });
  const ip = clientIp(incoming.get("x-forwarded-for"), undefined, hops);
  if (ip) out.set("x-forwarded-for", ip);
  const token = init.token ?? (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) out.set("authorization", `Bearer ${token}`);
  if (init.body !== undefined) out.set("content-type", "application/json");
  try {
    return await fetchWithin(TIMEOUT_MS, api + path, {
      whole: true,
      method: init.method ?? "GET", headers: out, cache: "no-store", redirect: "error",
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new AdminError(503, "unreachable");
  }
}

export async function call<T>(path: string, init?: { method?: string; body?: unknown; token?: string }): Promise<T> {
  const response = await backend(path, init);
  const data: unknown = response.status === 204 ? undefined : await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new AdminError(response.status, typeof detail === "string" ? detail : "");
  }
  return data as T;
}

/** For pages: no session or no admin role means the sign-in page; the backend decides, not the cookie. */
export async function load<T>(path: string): Promise<T> {
  if (!(await cookies()).has(SESSION_COOKIE)) redirect("/logowanie");
  try {
    return await call<T>(path);
  } catch (error) {
    if (error instanceof AdminError && (error.status === 401 || error.status === 403)) redirect("/logowanie?wygasla=1");
    if (error instanceof AdminError && error.status === 404) notFound();
    throw error;
  }
}

const ID = /^[A-Za-z0-9-]{1,36}$/;
export const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
