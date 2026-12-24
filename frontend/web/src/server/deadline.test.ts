import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchWithin } from "./deadline";

/** A fetch that never answers and never notices an abort, as measured under load. */
const deaf = () => new Promise<Response>(() => undefined);
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("fetchWithin", () => {
  it("ends the wait at the deadline even when fetch ignores the abort", async () => {
    vi.useFakeTimers(); vi.stubGlobal("fetch", vi.fn(deaf));
    const result = fetchWithin(1500, "http://api/x").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1499); let done = false; void result.then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0); expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1); expect(await result).toMatchObject({ name: "TimeoutError" });
  });
  it("covers a body that stalls after the headers when the whole answer is wanted", async () => {
    vi.useFakeTimers(); vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({ start() { /* never ends */ } }))));
    const result = fetchWithin(1500, "http://api/x", { whole: true }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1500); expect(await result).toMatchObject({ name: "TimeoutError" });
  });
  it("ends when the caller leaves, before or during the call", async () => {
    vi.stubGlobal("fetch", vi.fn(deaf));
    const during = new AbortController(); const result = fetchWithin(60_000, "http://api/x", { parent: during.signal, whole: true });
    during.abort(new Error("left")); await expect(result).rejects.toThrow("left");
    await expect(fetchWithin(60_000, "http://api/x", { parent: AbortSignal.abort(new Error("gone")), whole: true })).rejects.toThrow("gone");
  });
  it("passes an answer through unchanged, also one without a body", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"a":1}', { status: 422, headers: { "x-request-id": "r1" } })));
    const answer = await fetchWithin(1000, "http://api/x", { whole: true });
    expect([answer.status, answer.headers.get("x-request-id"), await answer.json()]).toEqual([422, "r1", { a: 1 }]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 }))); expect((await fetchWithin(1000, "http://api/x", { whole: true })).status).toBe(204);
  });
});
