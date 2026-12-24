import { RequireSession } from "@/engagement/session";
import { p } from "@/panel/copy";
import { MyListings } from "@/panel/listings";
import styles from "@/panel/panel.module.css";

export const metadata = { title: `${p.listings} | Homies`, robots: { index: false, follow: false } };
export default function Page() {
  return <div className={`container ${styles.page}`}><h1>{p.listings}</h1><RequireSession><MyListings /></RequireSession></div>;
}
