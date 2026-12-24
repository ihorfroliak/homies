import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/lib/actions";
import { load, type Schema } from "@/lib/api";

export type Work = Schema<"WorkOut">;
type Key = "start" | "wlasnosc" | "zdjecia" | "zgloszenia" | "historia" | "uzytkownicy";

/** Page frame with the work counters. Links never prefetch: opening some of these pages is recorded. */
export async function Shell({ here, title, lead, children }: { here: Key; title: string; lead?: ReactNode; children: ReactNode }) {
  const work = await load<Work>("/v1/admin/work");
  const nav: [Key, string, string, number?][] = [
    ["start", "/", "Do zrobienia"], ["wlasnosc", "/wlasnosc", "Prawo do mieszkania", work.ownership_claims], ["zdjecia", "/zdjecia", "Nowe zdjęcia", work.photos],
    ["zgloszenia", "/zgloszenia", "Zgłoszenia", work.moderation_targets], ["historia", "/historia", "Historia działań"], ["uzytkownicy", "/uzytkownicy", "Użytkownicy"],
  ];
  return (
    <div className="shell">
      <a className="skip" href="#tresc">Przejdź do treści</a>
      <div className="side">
        <strong>Homies · zespół</strong>
        <nav aria-label="Główna"><ul>{nav.map(([key, href, name, count]) => (
          <li key={key}><Link prefetch={false} href={href} aria-current={key === here ? "page" : undefined}>{name}{count ? <span className="count">{count}<span className="visually-hidden"> do zrobienia</span></span> : null}</Link></li>
        ))}</ul></nav>
        <form action={signOut}><button>Wyloguj się</button></form>
      </div>
      <main className="main" id="tresc" tabIndex={-1}>
        <header><h1>{title}</h1>{lead ? <p className="lead">{lead}</p> : null}</header>
        {children}
      </main>
    </div>
  );
}

export const PAGE_SIZE = 50;
export function pageOf(raw: string | string[] | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? n : 1;
}
export function Pager({ page, more, href }: { page: number; more: boolean; href: (page: number) => string }) {
  if (page === 1 && !more) return null;
  return <nav className="row" aria-label="Strony">{page > 1 ? <Link className="b" prefetch={false} href={href(page - 1)}>Poprzednie</Link> : null}<span>Strona {page}</span>{more ? <Link className="b" prefetch={false} href={href(page + 1)}>Następne</Link> : null}</nav>;
}
