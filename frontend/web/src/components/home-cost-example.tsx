import Link from "next/link";

import type { components } from "@/api/schema";
import { formatMoney, t } from "@/i18n";

import { coverOf, monthlyLabel, placeLabel } from "./listing/format";
import styles from "./home-cost-example.module.css";

type Classified = components["schemas"]["ClassifiedOut"];

/** The listing that shows best how rent becomes a total; undefined when none has extra costs. */
export function costExample(items: Classified[]): Classified | undefined {
  const complete = items.filter((l) => l.admin_fee > 0 && l.utilities_basis === "ESTIMATED" && (l.utilities_amount ?? 0) > 0);
  return complete.find((l) => coverOf(l)) ?? complete[0];
}

/** A real current listing as a cost receipt. Every amount comes from the API; nothing is summed here. */
export function HomeCostExample({ listing: l }: { listing: Classified }) {
  const cover = coverOf(l);
  return (
    <figure className={styles.example}>
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- /v1/media must not go through the optimiser (FE-001 §5)
        <img src={cover.url} alt="" width={cover.width_px ?? 800} height={cover.height_px ?? 600} loading="eager" decoding="async" />
      ) : null}
      <figcaption className={styles.receipt}>
        <p className={styles.label}>{t.home.example.label} · {placeLabel(l)}</p>
        <dl>
          <div><dt>{t.detail.rent}</dt><dd>{formatMoney(l.rent_amount, l.currency)}</dd></div>
          <div><dt>{t.detail.adminFee}</dt><dd>{formatMoney(l.admin_fee, l.currency)}</dd></div>
          <div><dt>{t.detail.utilities} ({t.detail.utilitiesEstimated})</dt><dd>{formatMoney(l.utilities_amount, l.currency)}</dd></div>
          <div className={styles.total}><dt>{t.home.example.total}</dt><dd>{monthlyLabel(l)}</dd></div>
          <div><dt>{t.home.example.start}</dt><dd>{formatMoney(l.move_in_total, l.currency)}</dd></div>
        </dl>
        <Link href={`/oferta/${l.id}`} data-listing-id={l.id}>{t.home.example.open} <span aria-hidden="true">→</span></Link>
      </figcaption>
    </figure>
  );
}
