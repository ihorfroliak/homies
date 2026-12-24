/**
 * fetch that is over after `ms` or when `parent` aborts, whatever fetch itself does.
 *
 * Passing the signal is not enough: under load the patched fetch of Next.js/Node
 * sometimes never hears the abort (measured: the timer fired for every call, yet a
 * whole batch of pages waited on for a silent backend). So the deadline also ends
 * the wait directly. `whole` reads the body inside the same deadline.
 */
export async function fetchWithin(ms: number, input: string | Request, init: RequestInit & { parent?: AbortSignal | null; whole?: boolean } = {}): Promise<Response> {
  const { parent, whole, ...rest } = init;
  const controller = new AbortController();
  let end!: (reason: unknown) => void;
  const over = new Promise<never>((_, reject) => { end = reject; });
  over.catch(() => undefined); // a late deadline after the answer is not an unhandled rejection
  const stop = (reason: unknown) => { end(reason); controller.abort(reason); };
  const timer = setTimeout(() => stop(new DOMException("The backend did not answer in time", "TimeoutError")), ms);
  const parentStop = () => stop(parent!.reason);
  if (parent?.aborted) parentStop();
  parent?.addEventListener("abort", parentStop, { once: true });
  const work = (async () => {
    const response = await fetch(input, { ...rest, signal: controller.signal });
    if (!whole || response.body === null) return response;
    return new Response(await response.arrayBuffer(), { status: response.status, statusText: response.statusText, headers: response.headers });
  })();
  work.catch(() => undefined);
  try {
    return await Promise.race([work, over]);
  } finally {
    // A streamed body keeps its deadline and its caller's abort; a finished one needs neither.
    if (whole) { clearTimeout(timer); parent?.removeEventListener("abort", parentStop); }
  }
}
