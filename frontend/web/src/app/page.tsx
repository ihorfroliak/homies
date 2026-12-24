import Link from "next/link";
import { cache, Suspense } from "react";

import { ListingCard } from "@/components/listing/listing-card";
import { SearchBox } from "@/components/search-box/search-box";
import { HomeAreas } from "@/components/home-areas";
import { HomeDistrictMap } from "@/components/home-district-map";
import { HomeExplorer } from "@/components/home-explorer";
import { costExample, HomeCostExample } from "@/components/home-cost-example";
import { fmt, formatMoney, t } from "@/i18n";
import { newest, resolvePlace } from "@/search/server";

import styles from "./page.module.css";

const QUICK_COSTS = [3000, 4000, 5000];

/**
 * Home (FE-VIS-002): the promise and the search first, proven by one real
 * listing's costs; then the newest listings, areas, the explorer and the owner
 * note. No invented statistics. Streamed parts disappear on error, never break.
 */
export default function HomePage() {
  return (
    <>
      <div className={styles.hero}>
        <div className={`container ${styles.heroGrid}`}>
          <div className={styles.promise}>
            <h1 id="home-heading" className={styles.title}>{t.home.heading}</h1>
            <p className={styles.lead}>{t.home.lead}</p>
            <ul className={styles.pillars}>
              <li>{t.home.pillars.fullCost}</li>
              <li>{t.home.pillars.fresh}</li>
              <li>{t.home.pillars.free}</li>
            </ul>
          </div>
          <div className={styles.example}>
            <Suspense fallback={<div className={styles.exampleSpace} aria-hidden="true" />}><CostExample /></Suspense>
          </div>
          <div className={styles.search}>
            <SearchBox />
            <nav aria-label={t.home.quick.label} className={styles.quick}>
              <ul>
                {QUICK_COSTS.map((cost) => (
                  <li key={cost}><Link href={`/wynajem/krakow?koszt_do=${cost}`} prefetch={false}>{fmt(t.home.quick.upTo, { amount: formatMoney(cost * 100) })}</Link></li>
                ))}
                <li><Link href="/wynajem/krakow?pokoje_od=2" prefetch={false}>{t.home.quick.rooms}</Link></li>
                <li><Link href="/wynajem/krakow?zwierzeta=tak" prefetch={false}>{t.home.quick.pets}</Link></li>
                <li><Link href="/wynajem/krakow?widok=mapa" prefetch={false}>{t.home.quick.map}</Link></li>
              </ul>
            </nav>
          </div>
        </div>
      </div>
      <div className={`container ${styles.body}`}>
        <Suspense fallback={<RailSkeleton />}>
          <NewestRail />
        </Suspense>
        <Suspense fallback={<HomeAreas areas={[]} loading />}>
          <KrakowAreas />
        </Suspense>
        <section className={styles.costs} aria-labelledby="koszty">
          <div>
            <h2 id="koszty">{t.home.costs.heading}</h2>
            <p>{t.home.costs.body}</p>
          </div>
          <dl className={styles.costRows}>
            <div><dt>{t.home.costs.monthly}</dt><dd>{t.home.costs.monthlyBody}</dd></div>
            <div><dt>{t.home.costs.start}</dt><dd>{t.home.costs.startBody}</dd></div>
          </dl>
        </section>
        <HomeExplorer><HomeDistrictMap /></HomeExplorer>
        <section className={styles.owner} aria-labelledby="dla-wlascicieli">
          <h2 id="dla-wlascicieli">{t.addListing.heading}</h2>
          <p>{t.addListing.body}</p>
          <Link className="btn btn--primary" href="/panel/oferty/nowa">{t.addListing.cta}</Link>
        </section>
      </div>
    </>
  );
}

// Share public reference resolution between independently streamed sections.
const krakow = cache(async () => {
  try { return await resolvePlace("krakow", undefined); }
  catch { return null; }
});

async function KrakowAreas() {
  const place = await krakow();
  return <HomeAreas areas={place?.areas ?? []} />;
}

const newestInKrakow = cache(async () => {
  try {
    const place = await krakow();
    return place?.localityId ? await newest({ localityId: place.localityId }, 6) : [];
  } catch {
    return [];
  }
});

async function CostExample() {
  const listing = costExample(await newestInKrakow());
  return listing ? <HomeCostExample listing={listing} /> : null;
}

async function NewestRail() {
  const items = await newestInKrakow();
  if (items.length === 0) return null;
  return (
    <section className={styles.rail} aria-labelledby="najnowsze">
      <div className={styles.railHead}>
        <h2 id="najnowsze">{t.newest.heading}</h2>
        <Link href="/wynajem/krakow">{t.newest.seeAll} <span aria-hidden="true">→</span></Link>
      </div>
      <ul className={styles.railList}>
        {items.map((l) => (
          <li key={l.id}>
            <ListingCard listing={l} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RailSkeleton() {
  return (
    <div className={styles.rail} aria-hidden="true">
      <ul className={styles.railList}>
        {[0, 1, 2].map((i) => (
          <li key={i} className={`skeleton ${styles.skeletonCard}`} />
        ))}
      </ul>
    </div>
  );
}
