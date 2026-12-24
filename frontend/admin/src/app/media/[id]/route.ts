import { AdminError, backend, isId } from "@/lib/api";

const IMAGE = /^image\/(jpeg|png|webp)$/;

/** A photo in any moderation state, through this server: the browser never holds a token. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!isId(id)) return new Response(null, { status: 404 });
  let upstream: Response;
  try { upstream = await backend(`/v1/admin/moderation/media/${id}/content`); }
  catch (error) { return new Response(null, { status: error instanceof AdminError ? error.status : 503 }); }
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !IMAGE.test(type)) return new Response(null, { status: upstream.ok ? 404 : upstream.status });
  return new Response(upstream.body, { headers: { "content-type": type } });
}
