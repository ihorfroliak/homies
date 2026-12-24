import Link from "next/link";
import { notFound } from "next/navigation";

import { isId, load, type Schema } from "@/lib/api";
import { FIELDS, label, shown, when } from "@/lib/labels";
import { DecisionForm } from "@/ui/forms";
import { Shell } from "@/ui/shell";

export const metadata = { title: "Przegląd zgłoszenia" };

type Facts = Record<string, unknown>;

function Head({ head }: { head: Schema<"HeadOut"> | null }) {
  return <section className="panel" aria-labelledby="stan"><h2 id="stan">Obecna decyzja</h2>{head ? <p><strong>{label(head.action)}</strong>, powód: {label(head.reason_code)}. {when(head.effective_from)}</p> : <p>Jeszcze żadnej.</p>}</section>;
}

function Reports({ reports, now }: { reports: Schema<"ModeratorReportOut">[]; now?: Facts }) {
  return (
    <section className="panel" aria-labelledby="zgl"><h2 id="zgl">Zgłoszenia ({reports.length})</h2>
      {reports.length === 0 ? <p>Brak otwartych zgłoszeń.</p> : null}
      <ul className="stack">{reports.map((r) => {
        const changed = now && r.snapshot ? FIELDS.filter(([key]) => shown((r.snapshot as Facts)[key]) !== shown(now[key])) : [];
        return (
          <li key={r.id} className="stack">
            <p className="row"><strong>{label(r.category)}</strong><span className="tag" data-tone={r.severity === "URGENT" ? "bad" : r.severity === "HIGH" ? "warn" : undefined}>{label(r.severity)}</span><span className="note">{when(r.created_at)}, {r.reporter_phone_verified ? "telefon potwierdzony" : r.reporter_email_verified ? "e-mail potwierdzony" : "kontakt niepotwierdzony"}</span></p>
            {r.description ? <p className="said">{r.description}</p> : <p className="note">Bez opisu.</p>}
            {changed.length > 0 ? <div className="scroll"><table><caption className="note">Zmieniło się od zgłoszenia</caption><thead><tr><th scope="col">Pole</th><th scope="col">Wtedy</th><th scope="col">Teraz</th></tr></thead><tbody>{changed.map(([key, name, format]) => <tr key={key} data-changed="true"><th scope="row">{name}</th><td>{shown((r.snapshot as Facts)[key], format)}</td><td>{shown(now![key], format)}</td></tr>)}</tbody></table></div> : null}
          </li>
        );
      })}</ul>
    </section>
  );
}

async function Listing({ id }: { id: string }) {
  const x = await load<Schema<"TargetOut">>(`/v1/admin/moderation/targets/LISTING/${id}`);
  const now = x.listing.current as Facts;
  return (
    <div className="two">
      <div className="stack">
        {x.review_request ? <section className="panel" aria-labelledby="prosba"><h2 id="prosba">Właściciel prosi o ponowne sprawdzenie</h2><p className="note">{when(x.review_request.created_at)}</p>{x.review_request.note ? <p className="said">{x.review_request.note}</p> : <p>Bez notatki.</p>}</section> : null}
        <Reports reports={x.reports} now={now} />
        <section className="panel" aria-labelledby="oferta"><h2 id="oferta">Oferta teraz {x.listing.is_public ? <span className="tag">Widoczna publicznie</span> : <span className="tag" data-tone="warn">Niewidoczna</span>}</h2>
          <dl className="facts">{FIELDS.map(([key, name, format]) => <div key={key} style={{ display: "contents" }}><dt>{name}</dt><dd>{shown(now[key], format)}</dd></div>)}</dl>
          {x.listing.media.length ? <ul className="thumbs">{x.listing.media.map((m, i) => (
            <li key={m.media_asset_id}><Link prefetch={false} href={`/zgloszenia/MEDIA/${m.media_asset_id}?oferta=${x.listing.id}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- private bytes, never the optimiser */}
              <img src={`/media/${m.media_asset_id}`} alt={`Zdjęcie ${i + 1}, ${label(m.moderation_state).toLowerCase()}. Otwórz przegląd zdjęcia`} loading="lazy" /></Link></li>
          ))}</ul> : <p className="note">Bez zdjęć.</p>}
        </section>
      </div>
      <div className="stack sticky"><Head head={x.head} /><div className="panel"><DecisionForm target="LISTING" id={id} head={x.head?.id ?? null} held={x.held} title="Twoja decyzja" /></div></div>
    </div>
  );
}

async function Message({ id }: { id: string }) {
  const x = await load<Schema<"MessageTargetOut">>(`/v1/admin/moderation/targets/MESSAGE/${id}`);
  const target = x.evidence.find((m) => m.is_target);
  const who = (m: Schema<"EvidenceMessageOut">) => m.message_type === "SYSTEM" ? "Homies" : m.sender_user_id && m.sender_user_id === target?.sender_user_id ? "Autor zgłoszonej wiadomości" : "Druga strona";
  return (
    <div className="two">
      <div className="stack">
        <Reports reports={x.reports} />
        <section className="panel" aria-labelledby="rozmowa"><h2 id="rozmowa">Fragment rozmowy</h2><p className="note">Widzisz tylko zgłoszoną wiadomość i najwyżej dwie przed nią i po niej.</p>
          <ol className="stack">{x.evidence.map((m) => <li key={m.id} className="said" data-target={m.is_target}><p className="note">{who(m)}, {when(m.created_at)}{m.is_target ? ". Zgłoszona" : ""}{m.redacted_at ? ". Usunięta dla uczestników" : ""}</p>{m.body}</li>)}</ol>
        </section>
      </div>
      <div className="stack sticky"><Head head={x.head} />
        <div className="panel">{x.removed ? <p>Ta wiadomość jest już usunięta.</p> : <DecisionForm target="MESSAGE" id={id} head={x.head?.id ?? null} title="Decyzja o wiadomości" />}</div>
        {x.conversation.status === "ACTIVE" ? <details className="panel"><summary>Decyzja o całej rozmowie</summary><DecisionForm target="CONVERSATION" id={x.conversation.id} head={null} title="Decyzja o rozmowie" /></details> : <p className="panel">Rozmowa jest zamknięta.</p>}
      </div>
    </div>
  );
}

async function Media({ id, listing }: { id: string; listing?: string }) {
  const x = await load<Schema<"MediaTargetOut">>(`/v1/admin/moderation/targets/MEDIA/${id}`);
  const from = listing && x.listing_ids.includes(listing) ? listing : undefined;
  return (
    <div className="two">
      <section className="panel" aria-labelledby="foto"><h2 id="foto">Zdjęcie: {label(x.moderation_state).toLowerCase()}</h2>
        {/* eslint-disable-next-line @next/next/no-img-element -- private bytes, never the optimiser */}
        {x.content_available ? <img src={`/media/${id}`} alt="Zdjęcie do oceny" style={{ maxWidth: "100%", borderRadius: 10 }} /> : <p>Pliku nie można pokazać.</p>}
        <p>Oferty z tym zdjęciem: {x.listing_ids.length === 0 ? "brak" : x.listing_ids.map((l, i) => <span key={l}>{i ? ", " : ""}<Link prefetch={false} href={`/zgloszenia/LISTING/${l}`}>{l.slice(0, 8)}</Link></span>)}</p>
      </section>
      <div className="stack sticky"><Head head={x.head} /><div className="panel">{x.moderation_state === "RESTRICTED" ? <p>To zdjęcie jest już zablokowane.</p> : <DecisionForm target="MEDIA" id={id} head={x.head?.id ?? null} listing={from} title="Twoja decyzja" />}</div></div>
    </div>
  );
}

export default async function Page({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { type, id } = await params;
  if (!isId(id) || !["LISTING", "MESSAGE", "MEDIA"].includes(type)) notFound();
  const { oferta } = await searchParams;
  return (
    <Shell here="zgloszenia" title={`Przegląd: ${label(type).toLowerCase()}`} lead={<Link prefetch={false} href="/zgloszenia">Wróć do listy</Link>}>
      {type === "LISTING" ? <Listing id={id} /> : type === "MESSAGE" ? <Message id={id} /> : <Media id={id} listing={isId(oferta) ? oferta : undefined} />}
    </Shell>
  );
}
