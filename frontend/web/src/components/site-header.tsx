import Link from "next/link";

import { t } from "@/i18n";
import { EngagementNavigation } from "@/engagement/navigation";
import { BrandMark } from "./brand-mark";
import { SiteNavigation } from "./site-navigation";

import styles from "./site-header.module.css";

/**
 * Desktop top bar (DESIGN-001 §2). Saved / messages / account entries arrive
 * with the slices that implement them (FE-003+). The bar links only to routes
 * that exist in this build, never to one that is not built.
 */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`container ${styles.inner}`}>
        <Link href="/" className={styles.logo} aria-label={`${t.meta.siteName} — strona główna`}>
          <BrandMark />Homies
        </Link>
        <SiteNavigation>
            <li>
              <Link href="/wynajem">{t.nav.search}</Link>
            </li>
            <EngagementNavigation />
            <li><Link href="/panel/oferty">{t.nav.forOwners}</Link></li>
        </SiteNavigation>
      </div>
      <noscript>
        <nav className={styles.noScriptNav} aria-label={t.nav.noScript}>
          <ul>
            <li><Link href="/wynajem">{t.nav.search}</Link></li>
            <li><Link href="/wynajem/krakow">{t.nav.krakow}</Link></li>
          </ul>
        </nav>
      </noscript>
    </header>
  );
}
