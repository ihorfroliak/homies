"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";

import { decide, decideClaim, decidePhoto, signIn, type Result } from "@/lib/actions";
import { canCloseEngagement, choices, type Target } from "@/lib/decisions";
import { CATEGORY } from "@/lib/labels";

const NONE: Result = {};
/** Submits without `<form action>`: React resets such a form afterwards, which would clear a refused draft. */
const send = (action: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
  startTransition(() => action(form));
};
function Said({ result }: { result: Result }) {
  return <>{result.error ? <p role="alert" className="error">{result.error}</p> : null}{result.done ? <p role="status" className="ok">{result.done}</p> : null}</>;
}

export function SignInForm({ expired }: { expired: boolean }) {
  const [result, action, pending] = useActionState(signIn, NONE);
  const [email, setEmail] = useState("");
  return (
    <form className="f" onSubmit={send(action)}>
      {expired && !result.error ? <p role="status">Sesja trwa 30 minut. Zaloguj się ponownie.</p> : null}
      <label className="t">E-mail<input name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="t">Hasło<input name="password" type="password" autoComplete="current-password" required /></label>
      <label className="t">Kod z aplikacji<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} aria-describedby="code-hint" /><small id="code-hint" className="note">6 cyfr z Google Authenticator lub podobnej aplikacji.</small></label>
      <Said result={result} />
      <button className="b" data-kind="go" disabled={pending}>{pending ? "Logujemy…" : "Zaloguj się"}</button>
    </form>
  );
}

export function ClaimForm({ id, verified, about }: { id: string; verified: boolean; about: string }) {
  const [result, action, pending] = useActionState(decideClaim, NONE);
  const [checked, setChecked] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <form className="f" onSubmit={send(action)} aria-label={`Decyzja: ${about}`}>
      <input type="hidden" name="id" value={id} />
      {refusing ? (
        <>
          <label className="t">Dlaczego odrzucasz? (tylko dla zespołu)<textarea name="reason" rows={2} required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="row"><button className="b" data-kind="bad" name="what" value="reject" disabled={pending}>Odrzuć</button><button className="b" type="button" onClick={() => setRefusing(false)}>Anuluj</button></div>
        </>
      ) : (
        <>
          <label className="c"><input type="checkbox" name="checked" checked={checked} onChange={(e) => setChecked(e.target.checked)} />{verified ? "Wiem, że oferty tego mieszkania zostaną wstrzymane" : "Dokument sprawdzony, imię i adres się zgadzają"}</label>
          <div className="row">
            {verified ? <button className="b" data-kind="bad" name="what" value="revoke" disabled={pending || !checked}>Cofnij prawo</button>
              : <><button className="b" data-kind="go" name="what" value="verify" disabled={pending || !checked}>Potwierdź prawo</button><button className="b" type="button" onClick={() => setRefusing(true)}>Odrzuć…</button></>}
          </div>
        </>
      )}
      <Said result={result} />
    </form>
  );
}

export function PhotoForm({ id, about }: { id: string; about: string }) {
  const [result, action, pending] = useActionState(decidePhoto, NONE);
  return (
    <form className="f" onSubmit={send(action)} aria-label={about}>
      <input type="hidden" name="id" value={id} />
      <div className="row"><button className="b" data-kind="go" name="what" value="approve" disabled={pending}>Zatwierdź</button><button className="b" data-kind="bad" name="what" value="reject" disabled={pending}>Odrzuć</button></div>
      <Said result={result} />
    </form>
  );
}

/** One moderation decision. Nothing is preselected, and a conflict keeps everything typed. */
export function DecisionForm({ target, id, head, held = false, listing, title }: { target: Target; id: string; head: string | null; held?: boolean; listing?: string; title: string }) {
  const router = useRouter();
  const [result, action, pending] = useActionState(decide, NONE);
  const [picked, setPicked] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const [close, setClose] = useState(false);
  const options = choices(target, held);
  const choice = options.find((c) => c.action === picked);
  // Somebody decided first: show the new state next to the untouched draft; sending again is a person's choice.
  useEffect(() => { if (result.head !== undefined) router.refresh(); }, [result, router]);
  const pick = (next: string) => { setPicked(next); setReason(""); setSure(false); setClose(false); };
  return (
    <form className="f" onSubmit={send(action)} aria-label={title}>
      <input type="hidden" name="target" value={target} /><input type="hidden" name="id" value={id} /><input type="hidden" name="held" value={held ? "1" : "0"} />
      <input type="hidden" name="head" value={(result.head !== undefined && target === "CONVERSATION" ? result.head : head) ?? ""} />
      {listing ? <input type="hidden" name="listing" value={listing} /> : null}
      <fieldset><legend>{title}</legend>
        {options.map((c) => <label key={c.action} className="c"><input type="radio" name="action" value={c.action} required checked={picked === c.action} onChange={() => pick(c.action)} /><span>{c.name}<small>{c.effect}</small></span></label>)}
      </fieldset>
      {choice?.reasons === "category" ? <label className="t">Powód<select name="reason" required value={reason} onChange={(e) => { setReason(e.target.value); setClose(false); }}><option value="">Wybierz</option>{Object.entries(CATEGORY).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label> : null}
      {choice?.reasons === "release" ? <label className="t">Powód<select name="reason" required value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Wybierz</option><option value="REINSTATED_REMEDIED">Problem naprawiony</option><option value="REINSTATED_DECISION_ERROR">Nasza decyzja była błędna</option></select></label> : null}
      {target === "LISTING" && canCloseEngagement(picked, reason) ? <label className="c"><input type="checkbox" name="close" checked={close} onChange={(e) => setClose(e.target.checked)} /><span>Zamknij też rozmowy i odwołaj oglądania<small>Najemcy nie napiszą już do właściciela, a przyszłe oglądania zostaną odwołane.</small></span></label> : null}
      {choice?.final ? <label className="c"><input type="checkbox" name="sure" required checked={sure} onChange={(e) => setSure(e.target.checked)} />Wiem, że tej decyzji nie da się cofnąć</label> : null}
      {choice ? <label className="t">Notatka dla zespołu (opcjonalnie)<textarea name="explanation" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label> : null}
      <Said result={result} />
      <button className="b" data-kind={choice?.reasons === "category" ? "bad" : "go"} disabled={pending || !choice}>{pending ? "Zapisujemy…" : "Zapisz decyzję"}</button>
    </form>
  );
}
