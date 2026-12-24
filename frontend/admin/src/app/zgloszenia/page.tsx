import Link from "next/link";

import { load, type Schema } from "@/lib/api";
import { label, when } from "@/lib/labels";
import { PAGE_SIZE, Pager, Shell, pageOf } from "@/ui/shell";

export const metadata = { title: "Zgłoszenia" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const page = pageOf(query.strona);
  const queue = await load<Schema<"QueuePage">>(`/v1/admin/moderation/queue?limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`);
  return (
    <Shell here="zgloszenia" title="Zgłoszenia" lead="Rozpoczęcie przeglądu zmienia status zgłoszenia na „w trakcie” i zapisuje się w historii.">
      {query.zapisano === "1" ? <p role="status" className="ok">Decyzja zapisana.</p> : null}
      {queue.items.length === 0 ? <p className="panel">Nie ma otwartych zgłoszeń.</p> : (
        <div className="scroll"><table>
          <thead><tr><th scope="col">Co</th><th scope="col">Pilność</th><th scope="col">Zgłoszenia</th><th scope="col">Czeka od</th><th scope="col">Stan</th><th scope="col"><span className="visually-hidden">Działanie</span></th></tr></thead>
          <tbody>{queue.items.map((q) => (
            <tr key={`${q.target_type}${q.target_id}`}>
              <th scope="row">{label(q.target_type)}<br /><span className="note">{q.target_id.slice(0, 8)}</span></th>
              <td>{q.max_severity ? <span className="tag" data-tone={q.max_severity === "URGENT" ? "bad" : q.max_severity === "HIGH" ? "warn" : undefined}>{label(q.max_severity)}</span> : "—"}</td>
              <td>{q.live_reports ? `${q.live_reports} (osoby: ${q.distinct_reporters}, z telefonem: ${q.phone_verified_reporters})` : "—"}{q.has_open_review_request ? <><br /><span className="tag" data-tone="warn">Właściciel prosi o sprawdzenie</span></> : null}</td>
              <td>{when(q.oldest_report_at ?? q.review_requested_at)}</td>
              <td>{q.held ? <span className="tag" data-tone="bad">Zablokowane przez nas</span> : label(q.head_action)}</td>
              <td>{["LISTING", "MESSAGE", "MEDIA"].includes(q.target_type) ? <Link prefetch={false} className="b" href={`/zgloszenia/${q.target_type}/${q.target_id}`}>Rozpocznij przegląd<span className="visually-hidden">: {label(q.target_type)} {q.target_id.slice(0, 8)}</span></Link> : <span className="note">Bez widoku</span>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <Pager page={page} more={queue.total > page * PAGE_SIZE} href={(n) => `/zgloszenia?strona=${n}`} />
    </Shell>
  );
}
