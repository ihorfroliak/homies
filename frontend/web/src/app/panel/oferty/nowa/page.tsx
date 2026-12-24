import { RequireSession } from "@/engagement/session";
import { p } from "@/panel/copy";
import { NewListing } from "@/panel/new-listing";
import styles from "@/panel/panel.module.css";

export const metadata = { title: `${p.add} | Homies`, robots: { index: false, follow: false } };
export default function Page() {
  return <div className={`container ${styles.page}`}><h1>{p.add}</h1><RequireSession><NewListing /></RequireSession></div>;
}
