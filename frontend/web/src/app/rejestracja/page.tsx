import { AuthForm } from "@/engagement/session";
import styles from "../logowanie/auth.module.css";
import { e } from "@/engagement/copy";
export const metadata = { title: e.register + " | Homies", robots: { index: false, follow: false } };
export default function Page() { return <div className={`container ${styles.page}`}><h1>{e.register}</h1><div className={styles.panel}><AuthForm registration /></div></div>; }
