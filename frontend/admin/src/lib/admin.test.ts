import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ values: new Map<string, string>(), set: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ has: (n: string) => jar.values.has(n), get: (n: string) => jar.values.has(n) ? { value: jar.values.get(n) } : undefined, set: jar.set }),
  headers: async () => new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }),
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { decide, decideClaim, decidePhoto, signIn } from "./actions";
import { SESSION_COOKIE, load } from "./api";
import { readEnv } from "./env";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(body), { status });
const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f; };
const sent = () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: init?.headers as Headers }));

beforeEach(() => { jar.values.clear(); jar.set.mockReset(); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("signing in", () => {
  const answer = (role: string, login = 200) => fetchMock.mockImplementation(async (url) => String(url).endsWith("/auth/login") ? json({ access_token: "acc", refresh_token: "ref", expires_in: 1800 }, login) : json({ id: "a", role }));

  it("keeps only the short access token, out of reach of scripts and other sites", async () => {
    answer("admin");
    await expect(signIn({}, form({ email: "a@example.com", password: "x" }))).rejects.toThrow("REDIRECT /");
    expect(jar.set.mock.calls).toEqual([[SESSION_COOKIE, "acc", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 1770 }]]);
  });

  it("gives an ordinary account no session, and the same answer as a wrong password", async () => {
    answer("host"); const ordinary = await signIn({}, form({ email: "a@example.com", password: "x" }));
    answer("admin", 401); const wrong = await signIn({}, form({ email: "a@example.com", password: "x" }));
    expect(ordinary.error).toBeTruthy(); expect(ordinary).toEqual(wrong); expect(jar.set).not.toHaveBeenCalled();
  });

  it("sends the person's own address to the rate limiter only behind a declared proxy", async () => {
    answer("host"); await signIn({}, form({})); expect(sent()[0]!.headers.get("x-forwarded-for")).toBeNull();
    fetchMock.mockClear(); vi.stubEnv("TRUST_PROXY_HOPS", "1"); await signIn({}, form({})); expect(sent()[0]!.headers.get("x-forwarded-for")).toBe("203.0.113.7");
  });
});

describe("pages", () => {
  it("ask the backend nothing without a session, and trust its refusal over the cookie", async () => {
    await expect(load("/v1/admin/work")).rejects.toThrow("REDIRECT /logowanie"); expect(fetchMock).not.toHaveBeenCalled();
    jar.values.set(SESSION_COOKIE, "old");
    for (const status of [401, 403]) { fetchMock.mockResolvedValueOnce(json({}, status)); await expect(load("/v1/admin/work")).rejects.toThrow("REDIRECT /logowanie?wygasla=1"); }
    expect(sent()[0]!.headers.get("authorization")).toBe("Bearer old");
    fetchMock.mockResolvedValueOnce(json({}, 404)); await expect(load("/v1/x")).rejects.toThrow("NOT_FOUND");
  });
});

describe("claims and photos", () => {
  it("need an explicit check before a right is confirmed or taken away", async () => {
    for (const what of ["verify", "revoke"]) expect((await decideClaim({}, form({ id: "c1", what }))).error).toBeTruthy();
    expect((await decideClaim({}, form({ id: "c1", what: "reject", reason: " a " }))).error).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockImplementation(async () => json({}));
    expect(await decideClaim({}, form({ id: "c1", what: "verify", checked: "on" }))).toEqual({ done: "Prawo potwierdzone." });
    expect(sent()[0]!.url).toMatch(/\/v1\/admin\/property-authorities\/c1\/verify$/);
  });
  it("never put a crafted id into a backend address", async () => {
    for (const id of ["../users", "a/b", "a?x=1", ""]) { expect((await decideClaim({}, form({ id, what: "verify", checked: "on" }))).error).toBeTruthy(); expect((await decidePhoto({}, form({ id, what: "approve" }))).error).toBeTruthy(); }
    expect((await decidePhoto({}, form({ id: "p1", what: "delete" }))).error).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("moderation decisions", () => {
  const base = { target: "LISTING", id: "l1", held: "0", head: "" };
  it("send exactly what was chosen, against the state that was shown", async () => {
    fetchMock.mockImplementation(async () => json({}, 201));
    await expect(decide({}, form({ ...base, head: "h1", action: "VISIBILITY_LIMITED", reason: "SCAM", close: "on", explanation: " kopia " }))).rejects.toThrow("REDIRECT /zgloszenia?zapisano=1");
    expect(sent()[0]!.body).toEqual({ target_type: "LISTING", target_id: "l1", action: "VISIBILITY_LIMITED", reason_code: "SCAM", expected_head_decision_id: "h1", explanation: "kopia", close_engagement: true });
  });
  it("never close conversations for a reason that does not allow it", async () => {
    fetchMock.mockImplementation(async () => json({}, 201));
    await expect(decide({}, form({ ...base, action: "CONTENT_EDIT_REQUIRED", reason: "SCAM", close: "on" }))).rejects.toThrow("REDIRECT");
    expect(sent()[0]!.body).not.toHaveProperty("close_engagement"); expect(sent()[0]!.body.expected_head_decision_id).toBeNull();
  });
  it("refuse a missing reason, an action of another target and an unconfirmed final step", async () => {
    for (const bad of [{ action: "VISIBILITY_LIMITED" }, { action: "CONTENT_REMOVED", reason: "SPAM" }, { action: "NO_ACTION", held: "1", reason: "SPAM" }, { target: "MESSAGE", action: "CONTENT_REMOVED", reason: "SPAM" }, { target: "USER", action: "NO_ACTION" }] as Record<string, string>[])
      expect((await decide({}, form({ ...base, ...bad }))).error, JSON.stringify(bad)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("report the newer decision once and do not send again on their own", async () => {
    fetchMock.mockImplementation(async () => json({ detail: "STALE_HEAD: the current decision is h2; refresh and decide again" }, 409));
    const result = await decide({}, form({ ...base, action: "NO_ACTION" }));
    expect(result.head).toBe("h2"); expect(result.error).toContain("Ktoś zdecydował przed Tobą"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("admit it when the outcome is unknown", async () => {
    fetchMock.mockRejectedValue(new TypeError("lost"));
    expect((await decide({}, form({ ...base, action: "NO_ACTION" }))).error).toContain("Nie wiemy"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("settings", () => {
  it("fail closed in production", () => {
    expect(() => readEnv({ NODE_ENV: "production" })).toThrow(/API_INTERNAL_URL/);
    expect(() => readEnv({ NODE_ENV: "production", API_INTERNAL_URL: "http://api" })).toThrow(/TRUST_PROXY_HOPS/);
    expect(readEnv({ NODE_ENV: "production", API_INTERNAL_URL: "http://api/", TRUST_PROXY_HOPS: "1" })).toEqual({ api: "http://api", hops: 1 });
  });
});
