import { AuthForm } from "@/engagement/session";
import styles from "./auth.module.css";
import { e } from "@/engagement/copy";
export const metadata = { title: e.login + " | Homies", robots: { index: false, follow: false } };
export default function Page() { return <div className={`container ${styles.page}`}><h1>{e.login}</h1><div className={styles.panel}><AuthForm /></div></div>; }
