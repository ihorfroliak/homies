import Link from "next/link";

import { load, type Schema } from "@/lib/api";
import { label, when } from "@/lib/labels";
import { ClaimForm } from "@/ui/forms";
import { PAGE_SIZE, Pager, Shell, pageOf } from "@/ui/shell";

export const metadata = { title: "Prawo do mieszkania" };
const STATES = { czekaja: ["UNVERIFIED", "Czekają"], potwierdzone: ["VERIFIED", "Potwierdzone"], odrzucone: ["REJECTED", "Odrzucone"] } as const;
type Tab = keyof typeof STATES;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const tab: Tab = typeof query.stan === "string" && Object.hasOwn(STATES, query.stan) ? (query.stan as Tab) : "czekaja";
  const page = pageOf(query.strona);
  const claims = await load<Schema<"ClaimPage">>(`/v1/admin/property-authorities?state=${STATES[tab][0]}&limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`);
  return (
    <Shell here="wlasnosc" title="Prawo do mieszkania" lead={<>Porównaj imię, nazwisko i adres z <a href="https://ekw.ms.gov.pl" target="_blank" rel="noopener noreferrer">księgą wieczystą</a> lub pełnomocnictwem. Każde otwarcie tej listy zapisujemy, bo zawiera dane prywatne.</>}>
      <nav className="tabs" aria-label="Stan">{Object.entries(STATES).map(([key, [, name]]) => <Link key={key} prefetch={false} href={`/wlasnosc?stan=${key}`} aria-current={key === tab ? "page" : undefined}>{name}</Link>)}</nav>
      {claims.items.length === 0 ? <p className="panel">Nic tu nie ma.</p> : null}
      <ul className="cards">{claims.items.map((c) => (
        <li key={c.id} className="panel two">
          <div className="stack">
            <h2>{c.address}</h2>
            <dl className="facts">
              {c.unit_number ? <><dt>Numer mieszkania</dt><dd>{c.unit_number}</dd></> : null}
              <dt>Osoba</dt><dd><strong>{c.holder_name ?? "Nie podano imienia i nazwiska"}</strong> ({label(c.authority_type)})</dd>
              <dt>Kontakt</dt><dd>{[c.account_email, c.account_phone].filter(Boolean).join(", ") || "—"}</dd>
              <dt>Oferty</dt><dd>{c.listings.length ? c.listings.map((l) => `${l.title} (${label(l.status).toLowerCase()})`).join(", ") : "—"}</dd>
              <dt>Zgłoszono</dt><dd>{when(c.created_at)}</dd>
            </dl>
          </div>
          <ClaimForm key={c.verification_state} id={c.id} verified={c.verification_state === "VERIFIED"} about={c.address} />
        </li>
      ))}</ul>
      <Pager page={page} more={claims.total > page * PAGE_SIZE} href={(n) => `/wlasnosc?stan=${tab}&strona=${n}`} />
    </Shell>
  );
}
