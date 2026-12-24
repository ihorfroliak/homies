import { load } from "@/lib/api";
import { when } from "@/lib/labels";
import { PAGE_SIZE, Pager, Shell, pageOf } from "@/ui/shell";

export const metadata = { title: "Historia działań" };
interface Entry { id: string; actor: string; action: string; entity_type: string; entity_id: string; data: unknown; created_at: string }

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = pageOf((await searchParams).strona);
  const rows = await load<Entry[]>(`/v1/admin/audit?limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`);
  return (
    <Shell here="historia" title="Historia działań" lead="Kto, co i kiedy zrobił. Tych wpisów nie da się tu zmienić ani usunąć.">
      <div className="scroll"><table>
        <thead><tr><th scope="col">Kiedy</th><th scope="col">Działanie</th><th scope="col">Czego dotyczy</th><th scope="col">Kto</th><th scope="col">Szczegóły</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td>{when(r.created_at)}</td><td><code>{r.action}</code></td><td><code>{r.entity_type} {r.entity_id.slice(0, 8)}</code></td><td><code>{String(r.actor).slice(0, 8)}</code></td><td><code>{r.data ? JSON.stringify(r.data) : "—"}</code></td></tr>)}</tbody>
      </table></div>
      <Pager page={page} more={rows.length === PAGE_SIZE} href={(n) => `/historia?strona=${n}`} />
    </Shell>
  );
}
