"use client";

import Link from "next/link";

import { monthlyLabel } from "@/components/listing/format";
import type { Schema } from "@/engagement/api";
import { useSession } from "@/engagement/session";
import { ErrorNotice, useResource } from "@/engagement/ui";
import { t } from "@/i18n";

import { p } from "./copy";
import styles from "./panel.module.css";

export function PanelNav({ current }: { current?: "listings" }) {
  return (
    <nav aria-label={p.listings} className={styles.nav}>
      <Link href="/panel/oferty" aria-current={current === "listings" ? "page" : undefined}>{p.listings}</Link>
      <Link href="/panel/leady">{p.leads}</Link>
      <Link href="/panel/ogladania">{p.viewings}</Link>
    </nav>
  );
}

export function MyListings() {
  const { user } = useSession();
  const listings = useResource<Schema<"ClassifiedOwnerOut">[]>("/v1/me/classifieds", user?.id);
  return (
    <>
      <PanelNav current="listings" />
      <ErrorNotice error={listings.error} retry={listings.reload} />
      {listings.loading ? <p role="status">{t.a11y.loading}</p> : null}
      {listings.data?.length === 0 ? <p className={styles.empty}>{p.empty}</p> : null}
      <ul className={styles.listings}>
        {listings.data?.map((l) => (
          <li key={l.id}>
            <div>
              <h2><Link href={`/panel/oferty/${l.id}`}>{l.title}</Link></h2>
              <p>{l.district ? `${l.district}, ${l.city}` : l.city} · {monthlyLabel(l)}</p>
            </div>
            <span className={styles.badge} data-status={l.moderation?.state === "HELD" ? "held" : l.status}>{p.status[l.status] ?? l.status}</span>
          </li>
        ))}
      </ul>
      <Link className="btn btn--primary" href="/panel/oferty/nowa">{p.add}</Link>
    </>
  );
}
