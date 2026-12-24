import styles from "./legal.module.css";

export interface LegalDocument { title: string; lead: string; sections: readonly { title: string; text?: readonly string[]; list?: readonly string[] }[] }

/** A draft for the lawyer (LAUNCH-001). Not in force: nobody is asked to accept it, and it says so first. */
export function LegalPage({ document: d }: { document: LegalDocument }) {
  return (
    <article className={`container ${styles.page}`}>
      <h1>{d.title}</h1>
      <p className={styles.draft} role="note">Projekt z 24 grudnia 2026. Ten dokument jeszcze nie obowiązuje i czeka na sprawdzenie przez prawnika.</p>
      <p>{d.lead}</p>
      {d.sections.map((s) => <section key={s.title}><h2>{s.title}</h2>{s.text?.map((p) => <p key={p}>{p}</p>)}{s.list ? <ul>{s.list.map((i) => <li key={i}>{i}</li>)}</ul> : null}</section>)}
    </article>
  );
}
